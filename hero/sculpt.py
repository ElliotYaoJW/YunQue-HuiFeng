"""《空楼闻钟》守钟人之女。Blender 后台离线建模与蒙皮。"""
from __future__ import annotations

import json
import math
import random
import sys
from collections import defaultdict
from pathlib import Path
from math import sin, cos, pi, exp, sqrt, atan2, tau, radians

import bpy
from mathutils import Vector

DIR = Path(__file__).resolve().parent
OUT = DIR.parent / "game" / "hero.glb"
V = Vector
X, Y, Z = V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1))
random.seed(20261220)
sinp = lambda a: sin(pi * a)
clamp = lambda a, lo=0, hi=1: min(hi, max(lo, a))
mix = lambda a, b, t: a + (b - a) * t


def smooth(t, a=0, b=1):
    u = clamp((t - a) / (b - a))
    return u*u*(3 - 2*u)


def rgb(h):
    if not isinstance(h, str):
        return V(h)
    return V(tuple((v/255)**2.2 for v in bytes.fromhex(h)))


def lerp_col(a, b, u):
    return mix(rgb(a), rgb(b), clamp(u))


def tint(c, a):
    return rgb(c) * a


def num(x, a):
    return x(a) if callable(x) else x


def row(k, u):
    for a, b in zip(k, k[1:]):
        if b[0] >= u:
            t = clamp((u-a[0])/(b[0]-a[0]))
            return [mix(p, q, t) for p, q in zip(a[1:], b[1:])]
    return k[-1][1:]


def weights(*bones):
    merged = defaultdict(float)
    for b, w in zip(bones[::2], bones[1::2]):
        if w > 1e-4:
            merged[b] += w
    assert 0 < len(merged) <= 4, merged
    return {b: w/sum(merged.values()) for b, w in merged.items()}


def hinge(a, b, k):
    return weights(a, 1-k, b, k)


def human(x, y, z):
    """以网页 Y 向上、-Z 向前为建模坐标，写入 Blender 时统一换轴。"""
    return V((x, -z, y))


NAVY = '1b2949'
INK = '10182b'
INDIGO = '293e69'
SLATE = '53658b'
SILK = 'ece2d3'
BRASS = 'ba7e41'
GILT = 'edbd71'
GLINT = 'ffde93'
RED = 'be2032'
ROSE = 'f04442'
BROWN = '422c2a'
LEATHER = '2e2228'
TAN = '765137'
BRONZE = '87603f'
JET = '17101a'
SKIN = 'd59e86'
FAIR = 'e6b49f'
WARM = 'ab6b59'
HAIR = '171526'
HIGHLIGHT = '3a323a'
JADE = '2de3e7'

# 用服装覆盖身体的区域不重复建内部皮肤。衣片和相邻骨骼共用权重。
bones = {}


def bone(name, parent, p, length=.055):
    bones[name] = parent, V(p), length


bone('Root', None, (0, 0, 0))
bone('Pelvis', 'Root', (0, .94, 0), .10)
bone('Spine', 'Pelvis', (0, 1.045, 0), .13)
bone('Chest', 'Spine', (0, 1.18, 0), .16)
bone('Neck', 'Chest', (0, 1.426, 0))
bone('Head', 'Neck', (0, 1.497, -.013), .125)
for side, s in [('R', 1), ('L', -1)]:
    bone('Temple'+side, 'Head', (s*.061,1.609,-.061),.026)
    bone('Shoulder'+side, 'Chest', (s*.089, 1.39, .0))
    bone('Upper'+side, 'Shoulder'+side, (s*.195, 1.395, 0), .083)
    bone('Fore'+side, 'Upper'+side, (s*.195, 1.099, 0), .075)
    bone('Hand'+side, 'Fore'+side, (s*.195, .838, 0), .055)
    bone('Thigh'+side, 'Pelvis', (s*.093, .921, 0), .094)
    bone('Calf'+side, 'Thigh'+side, (s*.093, .505, 0), .094)
    bone('Foot'+side, 'Calf'+side, (s*.093, .105, 0), .05)
    bone('Skirt'+side, 'Pelvis', (.11*s,.967,.012))
    bone('Hem'+side, 'Skirt'+side, (.15*s,.72,.042))
    # 后襟和侧摆各用一条骨链，收窄腰侧时保留背面绣花的展开空间。
    bone('BackSkirt'+side, 'Pelvis', (.078*s,.967,.012))
    bone('BackHem'+side, 'BackSkirt'+side, (.083*s,.72,.11))
bone('Chime','Head',(.072,1.705,.104),.015)
bone('Jian', 'HandR', (.195, .771, 0))
bone('FingersL', 'HandL', (-.195, .767, .0), .034)
bone('MidL', 'FingersL', (-.201,.743,.0),.019)
bone('EndsL', 'MidL', (-.192,.698,.0),.012)
bone('Pendent', 'Jian', (.195, .771, .157))
bone('Sheath', 'Pelvis', (-.184, .998, -.046))
bone('Knot', 'Pelvis', (.13, .996, -.115))
for strand in ['Tail', 'RibbonA', 'RibbonB']:
    points = [(.0,1.728,.089),(.0,1.718,.232),(.0,1.565,.244),(.0,1.397,.271)]
    if strand == 'RibbonA':
        points = [(-.016,1.724,.094),(-.083,1.639,.172),(-.14,1.462,.219),(-.163,1.284,.236)]
    if strand == 'RibbonB':
        points = [(.014,1.724,.094),(.084,1.621,.153),(.131,1.472,.192),(.164,1.354,.251)]
    for i, p in enumerate(points):
        bone(strand + str(i), 'Head' if i == 0 else strand+str(i-1), p, .026)


# 每个材质槽独立输出一张网格，避免每件衣饰都增加绘制调用。
class Part:
    def __init__(self):
        self.pos, self.colors, self.skin, self.faces, self.shading = [], [], [], [], []
        self.uv = []

    def vert(self, p, color, w, uv=None):
        self.pos.append(human(*p))
        self.colors.append(tuple(rgb(color))+(1,))
        self.skin.append({w:1.0} if isinstance(w,str) else w)
        self.uv.append(uv)
        return len(self.pos) - 1

    def face(self, f, shading=True):
        self.faces.append(f)
        self.shading.append(shading)


parts = defaultdict(Part)


def grid(m, n, fn, mat='Silk', wrap=False, flip=False, cap=False, soft=True):
    """按横向 u、纵向 v 铺网，传入点、染色和权重。"""
    obj = parts[mat]
    a = []
    for j in range(n+1):
        vs = []
        for i in range(m if wrap else m+1):
            vs.append(obj.vert(*fn(i/m, j/n)))
        a.append(vs)
        if j:
            for i in range(m):
                k = (i+1)%len(vs)
                quad = [a[j-1][i], a[j-1][k], vs[k], vs[i]]
                obj.face(quad[::-1] if flip else quad, soft)
    if cap and wrap:
        obj.face(a[0] if flip else a[0][::-1], False)
        obj.face(a[-1][::-1] if flip else a[-1], False)


def orb(center, size, c, w, mat='Silk', m=10, n=7, axes=(X,Y,Z)):
    if mat=='Bronze' and max(size)<.026:
        m,n=min(m,6),min(n,4)
    def vertex(u, v):
        a = -pi*1.0*u*2
        lat = (v-.5)*3.04
        q = V(center)+axes[0]*(size[0]*sin(a)*cos(lat))+axes[1]*(size[1]*sin(lat))-axes[2]*(size[2]*cos(a)*cos(lat))
        return q,num(c,v),w
    grid(m,n,vertex,mat,True,cap=True)


def shell(profile, c, w, mat='Silk', m=16, mod=None, cap=True, soft=True):
    """轮廓依次为高度、左右半径、前后半径、中心 X 与中心 Z。"""
    def vertex(u,v):
        k = round(v*(len(profile)-1))
        h,rx,rz,x,z = profile[k]
        a = -u*tau
        p = V((x+rx*sin(a),h,z-rz*cos(a)))
        cc = c(a,h,v) if callable(c) else c
        ww = w(a,h,v) if callable(w) else w
        if mod:
            p = mod(p,a,h,v)
        return p,cc,ww
    grid(m,len(profile)-1,vertex,mat,True,cap=cap,soft=soft)


def section(x, z, specs, *args, **kw):
    shell([(y, r, r if not etc else etc[0], x, z) for y,r,*etc in specs], *args, **kw)


def catmull(points, n):
    pts = [V(p) for p in points]
    res = []
    k = len(pts)-1
    for j in range(n+1):
        t = (j/n)*k
        i = min(k-1, int(t))
        t -= i
        a,b,c,d = pts[max(0,i-1)],pts[i],pts[i+1],pts[min(k,i+2)]
        res.append(.5*(2*b+t*((c-a)+t*((2*a-5*b+4*c-d)+t*(-a+3*b-3*c+d)))))
    return res


def tube(points, r, c, w, mat='Silk', m=6, n=None, axis=None, flatten=1., cap=True, soft=True):
    pts = catmull(points,n) if n else [V(q) for q in points]
    n = len(pts)-1
    axes = []
    for j in range(n+1):
        d = (pts[min(j+1,n)]-pts[max(0,j-1)]).normalized()
        x = V(axis) if axis is not None else axes[-1][0] if axes else (X if abs(d.x)<.8 else Z)
        y = d.cross(x)
        if y.length < 1e-7:
            y = d.orthogonal()
        y.normalize()
        x = y.cross(d)
        axes.append((x, y))
    def vertex(u,v):
        j = round(v*n)
        x,y = axes[j]
        radial = num(r,v)
        p = pts[j] + radial*(x*cos(tau*u)+y*(sin(tau*u)*num(flatten,v)))
        return p, num(c,v), num(w,v)
    grid(m,n,vertex,mat,True,cap=cap,soft=soft)


def ornament(points, w, r=.002, c=GILT, n=None, mat='Bronze'):
    tube(points,r,c,w,mat,3 if r<=.002 else 4,n=n,cap=r>.003)


def disc(center,left,up,r,s,w,c,mat='Bronze',m=12):
    p = V(center)
    d = left.cross(up).normalized()
    orb(p,(r,s,min(r,s)*.26),c,w,mat,m,5,(left,up,d))


def flower(center,left,up,r,w,mat='Bronze'):
    p = V(center)
    n = left.cross(up).normalized()
    for i in range(5):
        a = i*tau/5
        d = left*cos(a)+up*sin(a)
        disc(p+d*(r*.53),d,n.cross(d),r*.53,r*.33,w,BRASS,mat,7)
    disc(p+n*r*.18,left,up,r*.42,r*.42,w,GLINT,mat,8)
    disc(p+n*r*.31,left,up,r*.25,r*.25,w,RED,mat,8)


def ginkgo(surface, u,v,sz,angle,w,c=GILT,venation=True,mat="Bronze",stem=True):
    """一枚银杏绣叶。两侧叶瓣深度不同，放射状叶脉和翻边顺着衣面走。"""
    def point(x,y):
        a=u+sz*(x*cos(angle)-y*sin(angle))
        h=v+sz*(y*cos(angle)+x*sin(angle))
        return V(surface(a,h)),(w(a,h) if callable(w) else w)
    def leaf(s,t):
        a=(s-.5)*2.18
        crown=1-.188*exp(-92*(a+.025)**2)-.176*abs(a)**1.85
        crown+=.068*sin(3.4*a)+.017*cos(23*a)+.012*sin(45*a)
        radius=(.045+.955*t)*crown
        spread=.62+.38*t
        return point(spread*radius*sin(a),radius*cos(a)+.14*t*a*a)
    def vert(s,t):
        p,binding=leaf(s,t)
        fold=.765+.235*sin(s*tau*8+.74*t)
        tone=lerp_col(BRONZE,c,(.27+.58*t+.13*sinp(t))*fold)
        return p,tone,binding
    grid(22 if venation else 10,4 if venation else 2,vert,mat)
    if venation:
        for s in [.047,.173,.29,.397,.503,.604,.715,.834,.955]:
            arc=[leaf(s,t) for t in [.08,.29,.56,.84,1]]
            ornament([p for p,_ in arc],lambda t:arc[round(t*4)][1],sz*.016,'edd08c',mat=mat)
        arc=[leaf(i/22,1) for i in range(23)]
        ornament([p for p,_ in arc],lambda t:arc[round(t*22)][1],sz*.016,c,mat=mat)
    petiole=[point(-.07,-.33),point(.0,.07)] if stem else [point(0,-.034),point(.0,.08)]
    ornament([a for a,_ in petiole],lambda t:petiole[round(t)][1],sz*.028,c,mat=mat)


def torso_weight(h):
    if h < 1.115:
        return hinge('Pelvis','Spine',smooth(h,.987,1.108))
    return hinge('Spine','Chest',smooth(h,1.119,1.290))


def flex(w, q):
    return lambda a,h,v: hinge(*w,smooth(h,*q))


def loop_trim(gen,w,r=.0017,c=GILT,m=24,mat='Bronze'):
    ornament([gen(k/m) for k in range(m+1)],w,r,c,mat=mat)


def sign_pairs():
    yield 'L', -1
    yield 'R', 1

