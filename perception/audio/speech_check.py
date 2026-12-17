from speech import *
import threading
import datetime
import json

def run(threshold,score):
    words = vocabulary()
    k = Spotter(words,threshold,score)
    for i,word in enumerate(words+[None]):
        k.stream = k.k.create_stream()
        k.previous.clear()
        k.frames = 0
        data = [x for x,_ in wav_blocks(f"fixtures/{i}.wav",threading.Event(),False)]
        data.extend([np.zeros(STEP,'f')]*50)
        hits = [e for x in data for e in k.feed(x)]
        yield dict(expected=word,hits=hits)

if __name__ == '__main__':
    with open("synthetic.jsonl","a",encoding="utf8") as log:
        for threshold,score in [(.25,1.),(.15,1.5),(.1,2.)]:
            rows=list(run(threshold,score))
            print(threshold,score,[[e['word'] for e in r['hits']] for r in rows])
            print(json.dumps(dict(time=str(datetime.datetime.now()),source='Huihui',
                                  threshold=threshold,score=score,rows=rows),ensure_ascii=False),file=log)
