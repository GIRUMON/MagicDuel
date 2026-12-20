import os
import queue
import threading
import sys
import tkinter as tk
from tkinter import ttk, filedialog, messagebox
import logging
from speech import ROOT, sd, microphones, microphone, wav_blocks, WORDS, vocabulary, np
import trials
from feedback import Wand

os.chdir(ROOT)
logging.basicConfig(filename='trials/devices.log',encoding='utf8',level=logging.INFO,
                    format='%(asctime)s %(message)s')
root=tk.Tk()
root.title('P0.2   /   中文咒语识别实验室')
root.tk.call('tk','scaling',min(1.45,root.winfo_screenwidth()/850,root.winfo_screenheight()/540))
root.option_add('*Font',('Microsoft YaHei UI',10))
bg='#101925'
fg='#ecf3fc'
mint='#70ebc3'
root.configure(bg=bg,padx=16,pady=9)
style=ttk.Style()
style.theme_use('clam')
style.configure('Treeview',rowheight=25,background='#192839',foreground=fg,fieldbackground='#192839')
style.map('Treeview',background=[('selected','#226658')])
style.configure('Horizontal.TProgressbar',background=mint,troughcolor='#24354a')
messages=queue.SimpleQueue()
stop=threading.Event()
rows=trials.load()
devices={}
wands={s:Wand(s) for s in 'LR'}
for c in wands.values():
    c.start()
busy=False
closing=False
enabled=threading.Event()
record=tk.BooleanVar(value=True)
sound=tk.BooleanVar(value=False)
feedback=tk.BooleanVar()
scenes=['A 安静','B 音乐及战斗音效','C 普通聊天','D 快速','D 缓慢','D 轻声','D 大声','E 交替','E 同时','F 延迟','自由测试']


def line():
    f=tk.Frame(root,bg=bg)
    f.pack(fill='x',pady=3)
    return f


def label(f,text,color=fg,size=10,expand=False):
    w=tk.Label(f,text=text,background=bg,fg=color,anchor='w',font=('Microsoft YaHei UI',size))
    w.pack(side='left',padx=4,expand=expand,fill='x' if expand else 'none')
    return w


def btn(f,text,command,color='#334963'):
    w=tk.Button(f,text=text,command=command,bg=color,fg=fg,activebackground='#236b64',
                activeforeground=fg,relief='flat',padx=9,pady=3,cursor='hand2')
    w.pack(side='left',padx=3)
    return w


def combo(f,values,width):
    w=ttk.Combobox(f,values=values,state='readonly',width=width)
    w.pack(side='left',padx=3)
    if values:
        w.current(0)
    return w


def check(f,title,var,cmd=None):
    w=tk.Checkbutton(f,text=title,variable=var,command=cmd,fg=fg,bg=bg,
                     activeforeground=fg,activebackground=bg,selectcolor='#176853')
    w.pack(side='left')
    return w


def refresh():
    global devices
    devices=microphones()
    mic['values']=list(devices)
    mic.set(next((k for k,v in devices.items() if v==sd.default.device[0]),next(iter(devices),'')))


def reload_words():
    try:
        vals=['自由','无咒语']+vocabulary()
        expected['values']=vals
        if expected.get() not in vals:
            expected.current(0)
        update_stats()
    except Exception as exc:
        messagebox.showerror('词表错误',str(exc))


def update_stats(*args):
    summary.config(text=trials.stats(rows.values()))
    n=sum(r['scene']==scene.get() and r['expected']==expected.get() and r['mark']!='无效'
          for r in rows.values())
    progress.config(text=f'本项 {n} 条')


def append_row(r):
    uid=r['id']
    vals=(r['date'][11:],r['scene'],r['side'],r['expected'],
          ' / '.join(e['word'] for e in r['events']) or '—',r['mark'],
          r['latency_ms'] if r['latency_ms'] is not None else '—',
          r['send_ms'] if r['send_ms'] is not None else '—')
    if tree.exists(uid):
        tree.item(uid,values=vals)
    else:
        tree.insert('',0,iid=uid,values=vals)


def selected():
    return rows.get(tree.focus())


def draw(*args):
    wave.delete('all')
    r=selected()
    if not r:
        return
    path=r['source'] if r['scene']=='回放' else r['wav']
    if not path or r['error']:
        wave.create_text(10,22,anchor='w',text=r['error'] or '未保存录音',fill=fg)
        return
    try:
        with trials.wave.open(path) as f:
            samples=np.frombuffer(f.readframes(f.getnframes()),'<i2').astype('f')
        width=wave.winfo_width()
        if width < 2 or not len(samples):
            return
        step=int(np.ceil(len(samples)/width))
        peaks=np.maximum.reduceat(abs(samples),np.arange(0,len(samples),step))
        for i,h in enumerate(peaks/max(1,peaks.max())*24):
            x=i*step*width/len(samples)
            wave.create_line(x,26-h,x,27+h,fill=mint)
        for e in r['events']:
            x=(e['t']-r['start_t'])*width/r['duration']
            wave.create_line(x,0,x,53,fill='#71aafe',width=2)
        if r['end_ms'] is not None:
            x=r['end_ms']*width/(1000*r['duration'])
            wave.create_line(x,0,x,53,fill='#ffbb59',width=2)
    except Exception as exc:
        wave.create_text(10,22,anchor='w',text=str(exc),fill=fg)


def mark(value):
    r=selected()
    if r:
        r['mark']=value
        trials.save(r)
        append_row(r)
        update_stats()


def set_end(event):
    r=selected()
    if r and r['wav'] and not r['error']:
        try:
            trials.endpoint(r,event.x/wave.winfo_width()*1000*r['duration'])
            append_row(r)
            draw()
            update_stats()
        except ValueError as exc:
            status.config(text=str(exc))


def export():
    if rows:
        path=filedialog.asksaveasfilename(defaultextension='.csv',initialfile='咒语样本.csv')
        if path:
            trials.export(path,list(rows.values()))
            status.config(text='已导出 '+path)


def replay():
    r=selected()
    path=(r['source'] if r['scene']=='回放' else r['wav']) if r else ''
    if not path:
        path=filedialog.askopenfilename(filetypes=[('WAV','*.wav')])
    if path:
        start(path)


def start(path=None):
    global busy
    if busy:
        return
    try:
        if not path and mic.get() not in devices:
            raise ValueError('未选择麦克风')
        side='LR'[player.current()]
        row=trials.new_trial('回放' if path else scene.get(),expected.get(),side,
                             path or mic.get(),not path and record.get())
        stop.clear()
        source=wav_blocks(path,stop,listen=sound.get()) if path else microphone(devices[mic.get()],stop)
    except Exception as exc:
        messagebox.showerror('无法启动',str(exc))
        return
    def pulse(e):
        if enabled.is_set():
            wands[side].pulse(e)
    def notify(key,val):
        messages.put((key,val))
    busy=True
    for w in locked:
        w.config(state='disabled')
    status.config(text='加载中，请等待音量条启动…')
    current.config(text='等待输入',fg=fg)
    threading.Thread(target=trials.run,args=(row,source,notify,pulse),daemon=True).start()


def poll():
    global busy
    device_status.config(text='   '.join(name+(' 在线' if w.state.get('online') else ' 离线')
                                     for name,w in zip(('红 L','蓝 R'),wands.values())))
    while not messages.empty():
        key,val=messages.get()
        if key=='level':
            meter['value']=max(0,60+20*np.log10(max(val,1e-5)))
        elif key=='ready':
            status.config(text='正在识别   ·   念完请留约一秒再结束样本')
        elif key=='event':
            color='#ff8d91' if val['side']=='L' else '#80bfff'
            current.config(text=val['word']+'   '+val['clock'],fg=color)
            history.insert(0,f"{val['clock']}   {val['side']}   {val['word']}")
            history.delete(50,'end')
            root.after(180,lambda v=val:status.config(text=f"{v['word']}   ·   Joy-Con {v['feedback']}   ·   发送 {v.get('send_ms','—')} ms"))
        elif key=='done':
            busy=False
            meter['value']=0
            for w in locked:
                w.config(state='readonly' if isinstance(w,ttk.Combobox) else 'normal')
            rows[val['id']]=val
            append_row(val)
            tree.focus(val['id'])
            tree.selection_set(val['id'])
            tree.see(val['id'])
            update_stats()
            status.config(text=val['error'] or f"已记录 {val['duration']} s   ·   {val['mark']}   ·   抑制重复 {len(val['suppressed'])} 次")
    if closing and not busy:
        for w in wands.values():
            w.quit.set()
        for w in wands.values():
            w.join(2)
        root.destroy()
        return
    root.after(45,poll)


def close():
    global closing
    closing=True
    enabled.clear()
    stop.set()


f=line()
label(f,'咒语识别   /   P0.2',mint,15,True)
device_status=label(f,'搜索手柄')
check(f,'Joy-Con 反馈',feedback,lambda:enabled.set() if feedback.get() else enabled.clear())
f=line()
label(f,'麦克风')
mic=combo(f,[],40)
rescan=btn(f,'刷新',refresh)
meter=ttk.Progressbar(f,maximum=60)
meter.pack(side='left',fill='x',expand=True,padx=5)
label(f,'−60 ~ 0 dBFS')
f=line()
label(f,'施法方')
player=combo(f,['红方 L','蓝方 R'],9)
scene=combo(f,scenes,17)
scene.current(len(scenes)-1)
expected=combo(f,['自由'],10)
progress=label(f,'')
btn(f,'编辑词表',lambda:os.startfile(WORDS))
reload_btn=btn(f,'重新载入',reload_words)
f=line()
rec=check(f,'保存录音',record)
begin=btn(f,'开始采集',start,'#176956')
btn(f,'结束样本',stop.set,'#893e53')
play=btn(f,'回放所选',replay)
pick=btn(f,'打开 WAV',lambda:(p:=filedialog.askopenfilename(filetypes=[('WAV','*.wav')])) and start(p))
speaker=check(f,'扬声器监听回放',sound)
locked=[mic,rescan,player,scene,expected,reload_btn,rec,begin,play,pick,speaker]
f=line()
current=label(f,'等待输入',fg,17,True)
history=tk.Listbox(f,width=34,height=3,bg='#192839',fg=mint,bd=0,highlightthickness=0)
history.pack(side='right')
f=line()
status=label(f,'选择场景和预期咒语，每条单独开始、结束',mint,10,True)
label(f,'KWS 阈值 0.25   ·   无逐次置信度','#b4c6d7')
summary=label(line(),'',fg)
f=line()
headers=['时间','场景','侧','预期','命中','分类','末音→命中 ms','发送 ms']
tree=ttk.Treeview(f,columns=headers,show='headings',height=6,selectmode='browse')
for h,w in zip(headers,[80,130,40,90,160,90,125,80]):
    tree.heading(h,text=h)
    tree.column(h,width=w,anchor='center')
scroll=ttk.Scrollbar(f,command=tree.yview)
scroll.pack(side='right',fill='y')
tree.configure(yscrollcommand=scroll.set)
tree.pack(fill='both',expand=True)
tree.bind('<<TreeviewSelect>>',draw)
f=line()
for title in ['正确','误识别','漏识别','无效']:
    btn(f,title,lambda v=title:mark(v))
btn(f,'导出 CSV',export)
btn(f,'验收进度',lambda:messagebox.showinfo('真人验收',trials.coverage(rows.values())))
label(f,'点波形标末音（橙）   ·   蓝线为命中',mint)
wave=tk.Canvas(root,height=53,bg='#192839',highlightthickness=0)
wave.pack(fill='x')
wave.bind('<Button-1>',set_end)
wave.bind('<Configure>',draw)
for r in rows.values():
    append_row(r)
for w in (scene,expected):
    w.bind('<<ComboboxSelected>>',update_stats)
scene.bind('<<ComboboxSelected>>',lambda e:(expected.set('无咒语') if scene.get().startswith('C') else None,update_stats()))
reload_words()
refresh()
root.protocol('WM_DELETE_WINDOW',close)
poll()
if '--check' in sys.argv:
    root.after(300,lambda:start(str(ROOT/'fixtures/0.wav')))
    root.after(4200,lambda:print(current.cget('text'),status.cget('text'),root.winfo_geometry()))
    root.after(4400,close)
root.mainloop()
