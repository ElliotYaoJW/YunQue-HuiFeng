"""逐样本验收，另以 ffmpeg 的 ebur128 检查真峰值。"""
import array
import math
import subprocess
import sys
import wave
from pathlib import Path

HOME = Path(__file__).parent
FILES = ['miss', 'light', 'armor', 'break', 'finisher']


def db(x):
    return 20 * math.log10(max(1e-12, x / 32768))


def rms(x):
    return db((sum(a*a for a in x) / len(x))**.5)


for name in FILES:
    path = HOME / (name + '.wav')
    with wave.open(str(path), 'rb') as audio:
        sr = audio.getframerate()
        assert sr == 44100 and audio.getsampwidth() == 2 and audio.getnchannels() == 1
        data = array.array('h', audio.readframes(audio.getnframes()))
        if sys.byteorder != 'little':
            data.byteswap()
    assert data[0] == data[-1] == 0 and max(map(abs, data)) < 32767
    peak = db(max(map(abs, data)))
    tail = rms(data[-441:])
    pre = rms(data[4410:7938])
    impact = rms(data[7938:10143])
    print(f'{name:10} {len(data)/sr:.2f}s / peak {peak:.1f} / wind {pre:.1f} / first 50ms {impact:.1f} / tail {tail:.1f}')
    stat = subprocess.run(['ffmpeg', '-hide_banner', '-i', str(path),
                           '-filter:a', 'ebur128=peak=true', '-f', 'null', '-'],
                          capture_output=True, check=True, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    report = stat.stderr.decode('ascii', errors='ignore').split('Summary:')[-1]
    print(*[line.strip() for line in report.splitlines() if 'I:' in line or 'Peak:' in line])
