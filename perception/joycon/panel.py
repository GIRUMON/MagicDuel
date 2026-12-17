import tkinter as tk
from tkinter import ttk
from controller import Controller, EVENTS
import logging
import sys

BG, CARD, WHITE = '#101620','#1b2534','#f3f6fc'
MUTED = '#b2c3da'
root = tk.Tk()
root.tk.call('tk','scaling',min(float(root.tk.call('tk','scaling')),
                               root.winfo_screenheight()/550,root.winfo_screenwidth()/730))
root.title('魔杖实验室  /  Joy-Con HID')
root.configure(bg=BG)
root.option_add('*Font', ('Microsoft YaHei UI',10))
logging.basicConfig(filename='panel.log',level=logging.INFO,encoding='utf8',
                    format='%(asctime)s %(message)s')
def label(frame, text='', color=WHITE, size=10):
    w = tk.Label(frame,text=text,bg=frame['bg'],fg=color,anchor='w',
                 font=('Microsoft YaHei UI',size))
    w.pack(fill='x',pady=2)
    return w

def row(frame):
    w=tk.Frame(frame,bg=frame['bg'])
    w.pack(fill='x',pady=3)
    return w

def button(frame,text,command,color='#34475e'):
    b=tk.Button(frame,text=text,command=command,relief='flat',bg=color,fg=WHITE,
                activebackground='#466588',activeforeground=WHITE,cursor='hand2',padx=7,pady=4)
    b.pack(side='left',expand=True,fill='x',padx=2)
    return b

class Card:
    def __init__(self,parent,side,title,color):
        self.c=Controller(side)
        f=tk.Frame(parent,bg=CARD,padx=16,pady=12)
        f.pack(side='left',fill='both',expand=True,padx=5)
        label(f,title,color,16)
        self.info=label(f,color=MUTED)
        self.info.configure(width=43,wraplength=390)
        self.data=label(f)
        self.data.configure(height=4,justify='left',font=('Consolas',11))
        label(f,'生命灯    ·    点击切换 灭 / 亮 / 闪',color)
        t=row(f)
        self.lamps=[button(t,str(i+1),lambda i=i:self.cycle(i)) for i in range(4)]
        self.feedback=label(f,color=MUTED)
        label(f,'震动    ·    新指令会中断当前节奏',color)
        self.scales=[]
        for name,lo,hi,start in [('强度  %',0,100,65),('单次  ms',30,1500,150),
                                 ('次数',1,6,1),('间隔  ms',40,800,100)]:
            t=row(f)
            tk.Label(t,text=name,bg=CARD,fg=WHITE,width=9,anchor='w').pack(side='left')
            scale=tk.Scale(t,from_=lo,to=hi,orient='horizontal',bg=CARD,fg=WHITE,
                           troughcolor=BG,highlightthickness=0,bd=0,sliderlength=16)
            scale.set(start)
            scale.pack(fill='x',expand=True)
            self.scales.append(scale)
        t=row(f)
        button(t,'试震',self.play,'#226862')
        button(t,'停止',lambda:self.send('停止'))
        label(f,'事件测试',color)
        for group in [('施法成功','受到攻击','护盾生效'),('被缴械','恢复魔力')]:
            t=row(f)
            for e in group:
                button(t,e,lambda e=e:self.send(e))
        self.c.start()
        self.update()

    def send(self,event,value=None):
        if not self.c.submit(event,value):
            root.bell()

    def play(self):
        self.send('试震',tuple(s.get() for s in self.scales))

    def cycle(self,i):
        self.send('切灯',i)

    def update(self):
        s=self.c.state
        online=s.get('online')
        if online:
            self.info.config(text=f"在线   /   连接 #{s['session']}    ·    {s['frames']} 帧    ·    电池 {s['battery']}/4 " +
                             ('充电中' if s['charging'] else ''))
            self.data.config(text=('ACC raw  %6d %6d %6d\nGYR raw  %6d %6d %6d' % s['imu'])+
                             '\nKEY      '+(s['keys'] or '—'))
            self.feedback.config(text=f"读回 {s['leds']:02X}    目标 {s['target']:02X}    ·    {s['status']}    "+
                                 ('震动指令中' if s['running'] else ''))
        else:
            self.info.config(text=s['status'])
            self.data.config(text='ACC raw    —\nGYR raw    —\nKEY        —')
            self.feedback.config(text='无设备数据')
        for i,b in enumerate(self.lamps):
            v=s.get('leds',0)
            mode=2 if v & (16<<i) else int(bool(v & (1<<i)))
            b.config(text=f"{i+1}  "+('灭亮闪'[mode] if online else '—'),
                     bg=['#34475e','#18765e','#966320'][mode])
        root.after(80,self.update)

head=row(root)
head.configure(padx=12,pady=6)
tk.Label(head,text='双人魔杖  /  硬件测试',bg=BG,fg=WHITE,
         font=('Microsoft YaHei UI',15,'bold')).pack(side='left',padx=8)
button(head,'双方试震',lambda:[x.play() for x in cards])
button(head,'重置双方状态',lambda:[x.c.submit('重置') for x in cards])
body=row(root)
cards=[Card(body,'L','红方   /   Joy-Con L','#ff8787'),Card(body,'R','蓝方   /   Joy-Con R','#78bbff')]

def close():
    for x in cards:
        x.c.quit.set()
    for x in cards:
        x.c.join(2)
    root.destroy()

root.protocol('WM_DELETE_WINDOW',close)
if '--check' in sys.argv:
    root.withdraw()
    root.after(2000,lambda:print([x.c.state for x in cards]))
    root.after(2100,close)
root.mainloop()
