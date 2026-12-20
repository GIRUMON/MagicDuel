"""Streaming KWS. Inputs are mono float32, timestamps use perf_counter."""
import sys
import wave
import time
import queue
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "speech_lib"))
import numpy as np
import sounddevice as sd
import sherpa_onnx as so
from pypinyin import load_phrases_dict

MODEL = ROOT / "sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01"
RATE = 16000
STEP = 320
WORDS = ROOT / "spells.txt"


def vocabulary():
    words = WORDS.read_text(encoding="utf-8-sig").split()
    if not words or len(set(words)) != len(words) or any(
            not all('一' <= c <= '鿿' for c in w) for w in words):
        raise ValueError("请使用不重复的中文咒语，每行一条")
    return words


class Spotter:
    def __init__(self, words, threshold=.25, score=1.0):
        tokens = str(MODEL / "tokens.txt")
        load_phrases_dict({'反弹术': [['fǎn'],['tán'],['shù']]})
        phones = so.text2token(words, tokens, tokens_type="ppinyin")
        valid = {line.split()[0] for line in Path(tokens).read_text(encoding='utf8').splitlines() if line.strip()}
        for word, seq in zip(words,phones):
            if not seq or set(seq)-valid:
                raise ValueError(f"模型词表不支持 {word} {set(seq)-valid}")
        if len(set(map(tuple,phones))) != len(words):
            raise ValueError("存在同音咒语，请修改词表")
        lines = [' '.join(p) + ' @' + w for w,p in zip(words,phones)]
        keywords = ROOT / "keywords.local.txt"
        keywords.write_text('\n'.join(lines)+'\n', encoding="utf8")
        files = {k:str(next(p for p in MODEL.glob(k+"*.onnx") if "int8" not in p.name))
                 for k in ("encoder","decoder","joiner")}
        self.k = so.KeywordSpotter(**files, tokens=tokens, keywords_file=str(keywords),
                                   keywords_threshold=threshold, keywords_score=score)
        self.stream = self.k.create_stream()
        self.previous = {}
        self.frames = 0

    def feed(self, samples, rate=RATE):
        self.frames += len(samples)
        k,s = self.k,self.stream
        s.accept_waveform(rate, samples)
        while k.is_ready(s):
            k.decode_stream(s)
            word = k.get_result(s)
            if word:
                now = time.perf_counter()
                pos = self.frames / rate
                duplicate = pos - self.previous.get(word,-10) < 1.0
                self.previous[word] = pos
                result = dict(word=word, t=now, audio_ms=round(pos*1000),
                              tokens_ms=[round(v*1000) for v in k.timestamps(s)],
                              duplicate=duplicate, confidence=None)
                k.reset_stream(s)
                yield result


def microphones():
    return {f"{i} · {d['name']}":i for i,d in enumerate(sd.query_devices())
            if d['max_input_channels']}


def microphone(device, stop):
    blocks = queue.Queue(100)
    errors = queue.SimpleQueue()

    def callback(data, frames, timing, status):
        now = time.perf_counter()
        if status:
            errors.put(str(status))
        try:
            blocks.put_nowait((data[:,0].copy(), now - frames/RATE))
        except queue.Full:
            errors.put("处理积压，已停止采集")

    with sd.InputStream(device=device, samplerate=RATE, channels=1, dtype="float32",
                        blocksize=STEP, callback=callback):
        while not stop.is_set():
            if not errors.empty():
                raise IOError(errors.get())
            try:
                yield blocks.get(timeout=1)
            except queue.Empty:
                raise IOError("麦克风无数据")


def wav_blocks(path, stop, realtime=True, listen=False):
    from contextlib import nullcontext
    with wave.open(str(path)) as f:
        if (f.getnchannels(),f.getsampwidth(),f.getframerate()) != (1,2,RATE):
            raise ValueError("需要单声道 16 kHz PCM16 WAV")
        out = sd.OutputStream(samplerate=RATE, channels=1) if listen else nullcontext()
        with out:
            start = time.perf_counter()
            offset = 0
            while not stop.is_set() and (data := f.readframes(STEP)):
                x = np.frombuffer(data,'<i2').astype('float32')/32768
                if listen:
                    out.write(x[:,None])
                if realtime:
                    stop.wait(max(0,start+(offset+len(x))/RATE-time.perf_counter()))
                yield x, start+offset/RATE
                offset += len(x)


def pcm(x):
    return (np.clip(x,-1,1)*32767).astype('<i2').tobytes()
