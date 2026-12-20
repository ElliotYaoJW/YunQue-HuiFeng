"""剑战五种材质的声音草样。仅用标准库离线计算，不依赖声音素材。"""
import array
import math
import random
import sys
import wave
from math import exp, sin, cos, sqrt, tau
from pathlib import Path

RATE = 44100
HOME = Path(__file__).parent
HIT = 0.180


def frame(seconds: float) -> int:
    return round(seconds * RATE)


class Track:
    def __init__(self, duration: float, seed: int) -> None:
        self.buf = [0.] * frame(duration)
        self.rng = random.Random(seed)

    def mode(self, when, hz, amp, life, attack=.0008, bend=0., glide=.012):
        """指数衰减的振动模态。bend 为接触瞬间附加频率。"""
        start = frame(when)
        phase = self.rng.random() * tau if hz > 250 else .1
        stride = tau * hz / RATE
        extra = tau * bend / RATE
        loss = exp(-1 / (life * RATE))
        enter = exp(-1 / (attack * RATE))
        sweep = exp(-1 / (glide * RATE))
        transient = 1.
        for i in range(start, min(start + frame(life * 7.5), len(self.buf))):
            self.buf[i] += amp * (1. - transient) * sin(phase)
            phase += stride + extra
            extra *= sweep
            amp *= loss
            transient *= enter

    def air(self, when, hz, end_hz, q, amp, rise, fall):
        """频率滑动的二阶带通噪声。每 16 帧更新系数，按能量校准音色。"""
        start = frame(when)
        count = frame(rise + 6.5 * fall)
        y1 = y2 = x1 = x2 = 0.
        rand = self.rng.random
        for n in range(min(count, len(self.buf) - start)):
            t = n / RATE
            if n % 16 == 0:
                w = tau / RATE * hz * (end_hz / hz) ** min(1., t / (rise + fall))
                a = sin(w) / (2 * q)
                c = 2 * cos(w) / (1 + a)
                d = (a - 1) / (1 + a)
                b = a / (1 + a)
                gain = amp * sqrt(3 / b)
            x = rand() * 2 - 1
            y = b * (x - x2) + c * y1 + d * y2
            x2, x1, y2, y1 = x1, x, y1, y
            env = sin(.25 * tau * t / rise)**2 if t < rise else exp(-(t-rise) / fall)
            self.buf[start + n] += y * gain * env

    def slash(self, t, strength=1., scale=1.):
        # 宽带衣袖与刃口的窄带风声相差几毫秒，模拟掠过耳侧。
        for delay, hi, lo, q, level, rise, fall in [
            (.169, 180, 82, .95, .15, .144, .052),
            (.143, 720, 215, 1.4, .27, .112, .043),
            (.093, 1980, 500, 3.4, .24, .076, .023),
            (.056, 4890, 820, 1.55, .13, .041, .025),
            (.039, 2200, 630, 10, .079, .029, .033),
        ]:
            self.air(t-delay, hi*scale, lo*scale, q, level*strength, rise, fall)

    def contact(self, t, strength, pitch):
        self.mode(t, 95 * pitch, .83*strength, .053, .001, 137*pitch, .011)
        self.mode(t+.0005, 53 * pitch, .50*strength, .063, .0014, 48*pitch, .021)
        self.air(t, 350*pitch, 130*pitch, .78, .44*strength, .0015, .034)
        self.air(t, 1860*pitch, 620*pitch, .72, .72*strength, .0007, .010)
        self.air(t, 6210, 2100, 1.45, .57*strength, .0005, .005)

    def grit(self, t, count, span, strength, metal=False):
        r = self.rng.uniform
        for _ in range(count):
            p = self.rng.random() ** 1.7
            start = t + p * span
            hz = r(1050, 5200)
            level = strength * r(.3, 1.) * exp(-1.55*p)
            self.air(start, hz, hz*.66, 1.8, level, .0006, r(.0018, .0075))
            if metal:
                self.mode(start, hz, level*.82, r(.011,.061), .00044)
                self.mode(start, hz*.536, level*.44, r(.008,.024), .00065)

    def plate(self, t, strength, scale):
        # 铜件与刀身为两组异频振型。近频分量让尾音出现自然拍频。
        for hz, level, life in [
            (238,.27,.103), (311,.15,.132), (481,.27,.09), (722,.285,.178),
            (727,.09,.124), (1175,.19,.14), (1410,.11,.18), (1881,.16,.123),
            (2317,.14,.079), (3124,.14,.064), (3927,.10,.053), (5800,.06,.041)
        ]:
            self.mode(t, hz*scale, strength*level, life, .00055, .014*hz)

    def chamber(self, large=False):
        """石阶早反射与多路衰减尾音。反馈前低通，以免尾音抢占起音。"""
        dry = self.buf[:]
        for delay, gain in [(0.019,.083),(.032,-.072),(.051,.054),(.076,.038)]:
            offset = frame(delay)
            for n in range(offset, len(dry)):
                self.buf[n] += dry[n-offset]*gain
        for offset in (1583, 2143, 2821, 3313, 3823, 4507):
            ring = [0.]*offset
            index = 0
            low = 0.
            feedback = exp(-6.91*offset/RATE/(2.45 if large else .59))
            for i, x in enumerate(dry):
                low += .39*(ring[index]-low)
                ring[index] = x + feedback*low
                self.buf[i] += low*(.093 if large else .056)
                index = (index+1) % offset

    def save(self, name, level, drive, tail):
        self.chamber(name == 'finisher')
        data = self.buf
        dc = 0.
        for i, x in enumerate(data):
            dc += .004*(x-dc)
            x = math.tanh(drive*(x-dc))
            enter = min(1., i/frame(.004))
            leave = min(1., (len(data)-1-i)/frame(tail))
            data[i] = x*enter*(.5-.5*cos(math.pi*leave))
        peak = max(map(abs, data))
        pcm = array.array('h', (round(x * level * 32767 / peak) for x in data))
        if sys.byteorder != 'little':
            pcm.byteswap()
        with wave.open(str(HOME / (name+'.wav')), 'wb') as output:
            output.setparams((1, 2, RATE, 0, 'NONE', 'not compressed'))
            output.writeframes(pcm.tobytes())


def make_sounds():
    t = HIT
    a = Track(.70, 11)
    a.slash(t)
    a.save('miss', .385, .72, .11)

    a = Track(.86, 12)
    a.slash(t, .72, 1.19)
    a.contact(t, 1.04, 1.45)
    a.air(t+.013, 1490, 490, 1.6, .37, .003, .029)
    a.mode(t, 610, .21, .032)
    a.mode(t+.001, 2700, .055, .037)
    a.grit(t+.01, 26, .313, .23)
    a.air(t+.024, 2300, 1500, 3.2, .19, .0034, .015)
    for delay, scale in [(.042,.21),(.083,.125),(.128,.074),(.19,.043)]:
        a.contact(t+delay, scale, 1.65+delay)
    a.save('light', .627, .81, .14)

    a = Track(1.42, 13)
    a.slash(t, .78, .85)
    a.contact(t, 1.28, .98)
    a.plate(t+.001, 1.14, 1.)
    a.air(t+.033, 2700, 1350, 5, .118, .008, .032)
    a.grit(t+.029, 13, .189, .081, True)
    a.save('armor', .727, .93, .20)

    a = Track(1.80, 14)
    a.slash(t, .91, .76)
    a.contact(t, 1.65, .9)
    a.plate(t, .83, .77)
    a.mode(t+.009, 48, 1.20, .117, .006, 82, .031)
    a.mode(t+.012, 110, .50, .090, .003, 65, .021)
    a.air(t+.004, 305, 72, .82, .6, .013, .117)
    a.air(t+.012, 4400, 830, .94, .40, .008, .049)
    a.air(t+.022, 930, 340, .88, .54, .004, .042)
    a.grit(t+.009, 33, .225, .34, True)
    a.grit(t+.11, 61, .694, .17, True)
    for delay, scale in [(.066,.63),(.154,.29),(.252,.22),(.395,.14),(.557,.07)]:
        a.contact(t+delay, scale, 1.2+delay)
    a.save('break', .805, .75, .20)

    a = Track(4.80, 15)
    for t, base in [(.18, 732),(.56, 976)]:
        a.slash(t, .60, base/690)
        a.air(t, 5200, 1100, 2., .35, .001, .025)
        a.air(t+.006, 2130, 5700, 4.7, .125, .026, .035)
        a.air(t+.011, 900, 310, 1.35, .151, .004, .052)
        for ratio, amp, life in [(1,.125,.17),(1.011,.084,.135),(2.71,.099,.127),
                                 (3.83,.064,.09),(5.25,.047,.057),(1.81,.082,.091),
                                 (1.857,.068,.075),(.65,.11,.043)]:
            a.mode(t, base*ratio, amp, life, .001, -base*ratio*.042, .006)
    t = 1.07
    a.slash(t, .93, .80)
    a.air(.67, 156, 720, 2.11, .14, .34, .028)
    a.contact(t, 1.38, .83)
    a.grit(t+.012, 26, .53, .14, True)
    a.air(t+.013, 290, 70, 1.12, .30, .018, .21)
    for hz, amp, life in [(61,.28,.94),(122,.414,1.17),(122.65,.127,.93),
                          (145,.123,.78),(183,.15,.80),(242,.25,.79),(247,.09,.68),
                          (318,.111,.51),(407,.118,.45),(521,.067,.37),
                          (734,.078,.54),(998,.07,.31),(1424,.06,.20),
                          (2132,.051,.15),(3200,.036,.11)]:
        a.mode(t, hz, amp, life, .003 if hz>400 else .012, .011*hz, .022)
    a.save('finisher', .762, .93, .77)


if __name__ == '__main__':
    make_sounds()
