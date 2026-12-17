import threading
import json
import datetime
from speech import *
from feedback import Wand

def check():
    pair = [Wand(s) for s in 'LR']
    for c in pair:
        c.start()
    try:
        time.sleep(1.5)
        for i,c in enumerate(pair):
            k=Spotter(vocabulary())
            events=[]
            for x,t in wav_blocks(f"fixtures/{i}.wav",threading.Event()):
                for e in k.feed(x):
                    c.pulse(e)
                    events.append(e)
            time.sleep(.25)
            row = dict(time=str(datetime.datetime.now()), side=c.side, source=f"fixtures/{i}.wav",
                       events=events,online=c.state.get('online'),running=c.state.get('running'))
            print(row)
            with open("chain.jsonl","a",encoding="utf8") as f:
                print(json.dumps(row,ensure_ascii=False),file=f)
    finally:
        for c in pair:
            c.quit.set()
        for c in pair:
            c.join(2)

if __name__=='__main__':
    check()
