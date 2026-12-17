"""One continuous session or one labeled utterance per trial."""
import csv
import datetime
import json
import math
import time
import wave
from pathlib import Path
from speech import ROOT, RATE, STEP, Spotter, np, pcm, vocabulary

DATA = ROOT / 'trials'
DATA.mkdir(exist_ok=True)
LOG = DATA / 'samples.jsonl'


def save(row):
    with LOG.open('a', encoding='utf8') as f:
        print(json.dumps(row,ensure_ascii=False),file=f)


def load():
    rows = {}
    if LOG.exists():
        for line in LOG.read_text(encoding='utf8').splitlines():
            if line.strip():
                row = json.loads(line)
                # Copied trial records can still point to the original PC.
                local_wav = DATA / (row['id'] + '.wav')
                if row.get('wav') and local_wav.is_file():
                    row['wav'] = str(local_wav)
                if row['scene'] == '回放':
                    source = Path(row['source'])
                    fixture = ROOT / 'fixtures' / source.name
                    if source.parent.name == 'fixtures' and fixture.is_file():
                        row['source'] = str(fixture)
                rows[row['id']] = row
    return rows


def new_trial(scene, expected, side, source, record):
    now = datetime.datetime.now()
    uid = now.strftime('%Y%m%d_%H%M%S_%f')
    return dict(id=uid, date=now.isoformat(timespec='seconds'), scene=scene,
                expected=expected, side=side, source=source, words=vocabulary(),
                wav=str(DATA / (uid+'.wav')) if record else '', events=[], suppressed=[],
                duration=0, mark='', end_ms=None, latency_ms=None, send_ms=None,
                error='', threshold=.25, score=1.0)


def run(row, blocks, notify, feedback):
    writer = None
    count = 0
    wall = time.time()-time.perf_counter()
    try:
        k = Spotter(row['words'])
        if row['wav']:
            writer = wave.open(row['wav'],'wb')
            writer.setparams((1,2,RATE,0,'NONE','NONE'))
        def process(x, stamp):
            for event in k.feed(x):
                event['clock'] = datetime.datetime.fromtimestamp(wall+event['t']).strftime('%H:%M:%S.%f')[:-3]
                event['block_ms'] = round(1000*(event['t']-stamp-len(x)/RATE),2)
                if event['duplicate']:
                    row['suppressed'].append(event)
                    continue
                event.update(side=row['side'],feedback='关闭')
                feedback(event)
                row['events'].append(event)
                notify('event',event)

        for x,stamp in blocks:
            if not count:
                row['start_t'] = stamp
                notify('ready',None)
            if writer:
                writer.writeframesraw(pcm(x))
            count += len(x)
            notify('level',float(np.sqrt(np.mean(x*x))))
            process(x,stamp)
        if not count:
            raise ValueError('没有音频')
        # Drain the model lookahead in real time, outside the recorded sample.
        for _ in range(35):
            stamp = time.perf_counter()
            time.sleep(STEP/RATE)
            process(np.zeros(STEP,'f'),stamp)
        time.sleep(.12)
    except Exception as exc:
        row['error'] = str(exc) or type(exc).__name__
    finally:
        if writer:
            writer.close()
        row['duration'] = round(count/RATE,3)
        hits = [e['word'] for e in row['events']]
        if row['error']:
            row['mark']='无效'
        elif row['expected']=='无咒语':
            row['mark']='误识别' if hits else '正确'
        elif row['expected']=='自由':
            row['mark']='待复核'
        else:
            row['mark']=('漏识别' if not hits else '正确' if hits==[row['expected']] else '误识别')
        if len(hits)==1:
            row['send_ms']=row['events'][0].get('send_ms')
        save(row)
        notify('done',row)


def endpoint(row, ms):
    if len(row['events']) != 1 or not 0 <= ms <= row['duration']*1000:
        raise ValueError('只支持有一个命中事件的样本，请在波形内点选末音')
    row['end_ms']=round(ms,1)
    row['latency_ms']=round((row['events'][0]['t']-row['start_t'])*1000-ms,1)
    save(row)


def p95(values):
    return sorted(values)[math.ceil(len(values)*.95)-1] if values else '—'


def stats(rows):
    valid = [r for r in rows if not r['error'] and r['mark'] not in ('无效','待复核')
             and r['scene']!='回放']
    parts=[]
    for scene in 'AB':
        group=[r for r in valid if r['scene'].startswith(scene) and r['expected'] in r['words']]
        n=len(group)
        ok=sum(r['mark']=='正确' for r in group)
        parts.append(f'{scene} {ok}/{n}'+(f' {ok/n:.1%}' if n else ''))
    chat=[r for r in valid if r['scene'].startswith('C') and r['expected']=='无咒语']
    parts.append(f"C {sum(len(r['events']) for r in chat)} 次/{sum(r['duration'] for r in chat):.0f}s")
    measured=[r for r in valid if r['mark']=='正确' and r['expected'] in r['words']]
    lat=[r['latency_ms'] for r in measured if r['latency_ms'] is not None]
    send=[r['send_ms'] for r in measured if r['send_ms'] is not None]
    return '  |  '.join(parts)+f"  |  末音→命中 P95 {p95(lat)} ms (n={len(lat)})  |  命中→发送 P95 {p95(send)} ms (n={len(send)})"


def export(path,rows):
    with open(path,'w',newline='',encoding='utf-8-sig') as f:
        fields=list(dict.fromkeys(k for row in rows for k in row))
        writer=csv.DictWriter(f,fieldnames=fields)
        writer.writeheader()
        for row in rows:
            writer.writerow({k:json.dumps(v,ensure_ascii=False) if isinstance(v,list) else v
                             for k,v in row.items()})


def coverage(rows):
    words = vocabulary()
    lines = ['仅统计当前词表、已分类的麦克风样本。每格为正确数 / 样本数。']
    for scene in 'AB':
        group = [r for r in rows if r['scene'].startswith(scene) and r['words']==words
                 and not r['error'] and r['mark'] in ('正确','误识别','漏识别')
                 and r['expected'] in words]
        missing=0
        lines.append('')
        for word in words:
            subset = [r for r in group if r['expected']==word]
            missing += max(0,10-len(subset))
            lines.append(f"{scene}   {word}    {sum(r['mark']=='正确' for r in subset)} / {len(subset)}")
        ok=sum(r['mark']=='正确' for r in group)
        lines.append(f"{scene}   还缺 {missing} 条" + (f"    准确率 {ok/len(group):.1%}" if group else ''))
    return '\n'.join(lines)
