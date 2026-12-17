"""Local integration check. Only synthesized audio is persisted."""
from threading import Event
import datetime
import tempfile
import csv
import trials
from speech import *

def verify():
    print(datetime.datetime.now().isoformat(), 'integration')
    stop=Event()
    source=microphone(sd.default.device[0],stop)
    k=Spotter(vocabulary())
    live_count=0
    try:
        for _ in range(100):
            x,_=next(source)
            live_count += len(list(k.feed(x)))
    finally:
        source.close()
    print('live mic 100 blocks, unlabelled detections',live_count)
    with tempfile.TemporaryDirectory(dir=ROOT) as path:
        trials.DATA=Path(path)
        trials.LOG=Path(path)/'log.jsonl'
        sample=ROOT/'fixtures/0.wav'
        for n in range(2):
            row=trials.new_trial('回放','火球术','L',str(sample),n==0)
            trials.run(row,wav_blocks(sample,stop),lambda *_:None,lambda _:None)
            print('synthetic',row['duration'],[e['word'] for e in row['events']],row['error'])
            assert row['mark']=='正确'
            if n==0:
                sample=Path(row['wav'])
                with wave.open(str(sample)) as f:
                    x=np.frombuffer(f.readframes(f.getnframes()),'<i2')
                ms=(np.nonzero(abs(x)>500)[0][-1]+1)/16
                trials.endpoint(row,ms)
                print('endpoint persistence check, synthetic last sample >500 at',ms,'ms')
        rows=list(trials.load().values())
        assert rows[0]['end_ms']==round(ms,1)
        assert len(rows)==2 and 'n=0' in trials.stats(rows)
        target=Path(path)/'export.csv'
        trials.export(target,rows)
        with target.open(encoding='utf-8-sig') as f:
            assert len(list(csv.DictReader(f)))==2
        print('record -> replay -> endpoint -> CSV OK, excluded from human stats')

if __name__=='__main__':
    verify()
