from controller import Controller
from time import monotonic, sleep
from datetime import datetime

def main():
    pair = [Controller(s) for s in 'LR']
    print(datetime.now().isoformat(timespec='seconds'))
    for c in pair:
        c.start()
    try:
        sleep(2)
        for event, mask, pulses in [('施法成功',15,1),('受到攻击',7,1),('护盾生效',7,2),
                                    ('被缴械',0,3),('恢复魔力',15,0),('重置',15,0)]:
            for c in pair:
                if not c.submit(event):
                    raise IOError(c.state)
            until = monotonic()+.85
            counts = [0,0]
            previous = [False,False]
            while monotonic() < until:
                for i,c in enumerate(pair):
                    active = c.state['running']
                    counts[i] += int(active and not previous[i])
                    previous[i] = active
                sleep(.005)
            print(event, counts, [c.state['leds'] for c in pair], previous)
            for i,c in enumerate(pair):
                s = c.state
                if s['leds'] != mask or s['status'] != event or counts[i]!=pulses or previous[i]:
                    raise RuntimeError(s)
    finally:
        for c in pair:
            c.quit.set()
        for c in pair:
            c.join(3)

if __name__ == '__main__':
    main()
