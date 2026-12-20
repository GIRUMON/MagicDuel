"""Real hardware only. Run with panel closed."""
from joycon import *
from datetime import datetime

def check():
    ports = {}
    print(datetime.now().isoformat(timespec='seconds'))
    try:
        for s in PID:
            info, = detect(s)
            p = ports[s] = Port(s, info)
            p.init()
            print(s, hex(PID[s]), p.frames, p.sample)
        left,right = ports.values()
        def verify(pair):
            actual = tuple(p.command(0x31)[0] for p in ports.values())
            print('LED target', pair, 'readback', actual)
            if actual != pair:
                raise IOError('LED mismatch')
        for p in ports.values():
            p.command(0x30,15)
        verify((15,15))
        state = [15,15]
        for i in range(16):
            index = i%2
            state[index] = 1 << (i//2)
            (left,right)[index].command(0x30,state[index])
            verify(tuple(state))
        for active in ['L','R','LR']:
            try:
                for s in active:
                    p = ports[s]
                    p.wave = vibration(s, 55 if s=='L' else 85)
                    p.send()
                sleep(.095)
            finally:
                for p in ports.values():
                    p.stop()
            print(active, 'rumble and stop writes returned')
            sleep(.15)
        for p in ports.values():
            p.command(0x30,15)
        verify((15,15))
        for p in ports.values():
            print(p.side, p.frames, p.sample)
        left.close()
        del ports['L']
        before = right.frames
        left = ports['L'] = Port('L', detect('L')[0])
        left.init()
        right.collect(.15)
        print('L handle reopened frames',left.frames,'R additional frames',right.frames-before)
    finally:
        for p in ports.values():
            try:
                p.close()
            except OSError as e:
                print(e)

if __name__ == '__main__':
    check()
