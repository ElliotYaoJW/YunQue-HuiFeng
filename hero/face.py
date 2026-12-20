"""建模以发际、眼角、眉弓、鼻翼和唇缝作为测点。三维表面只对齐肤色纹理，轮廓与光照由网格提供。"""
from bisect import bisect_right
from functools import lru_cache

from sculpt import *


class Profile:
    """分段三次曲线；各控制环之间的切线限幅，避免颏部、颧骨和鼻尖出现折面。"""

    def __init__(self, keys):
        self.keys = [p[0] for p in keys]
        self.rows = [p[1:] for p in keys]
        slopes = [tuple((q-p)/(b[0]-a[0]) for p,q in zip(a[1:],b[1:])) for a,b in zip(keys,keys[1:])]
        self.m = [slopes[0]]
        for a,b in zip(slopes,slopes[1:]):
            self.m.append(tuple(2*x*y/(x+y) if x*y>0 else 0 for x,y in zip(a,b)))
        self.m.append(slopes[-1])

    @lru_cache(maxsize=2048)
    def __call__(self, x):
        i = max(0,min(len(self.keys)-2,bisect_right(self.keys,x)-1))
        span = self.keys[i+1]-self.keys[i]
        t = clamp((x-self.keys[i])/span)
        return tuple(a+t*(m*span+t*(3*(b-a)-(2*m+n)*span+t*(2*(a-b)+(m+n)*span)))
                     for a,b,m,n in zip(self.rows[i],self.rows[i+1],self.m[i],self.m[i+1]))


# 以图中瞳距对应真实 62 mm。测点依次为纵坐标、横向半径、前深、后深、颞部曲率、
# 双侧有效皮肤半宽和中线。颅顶以上让发根完全包住头皮。
PPM=5610
HEAD='Head'
profile=Profile([
    (-170,4,7,8,.99,48,630),(-145,26,26,29,.98,60,630),(-54,49,53,51,.94,108,630),
    (80,64,70,77,.82,113,630),(195,71.5,78.4,87,.79,104,630),
    (318,74.3,82.3,93,.76,260,630),(402,73.8,83.6,94,.80,328,630),
    (461,72.4,83.3,93,.75,354,631),(526,72.2,79.9,92,.73,364,633),
    (570,72.5,78.5,90,.71,363,634),(628,73.2,79.66,87,.691,357,636),
    (674,73.2,81.42,84,.703,346,636),(741,70.7,82.76,80,.724,331,637),
    (805,67.28,83.68,75,.73,317,637.5),(891,61.78,84.83,64,.74,298,638),
    (945,58.17,84.71,54,.768,278,639),(992,52.79,83.6,42,.813,250,639),
    (1030,46.94,82.48,29,.847,218,639),(1070,39.59,82.31,11,.883,185,639),
    (1109,31.63,82.39,-11,.938,138,638),(1146,19.2,80.7,-36,.957,84,636),
    (1159,10.7,77.9,-49,.96,48,636),(1164,4.5,75.2,-65,.977,11,635)])
nose=Profile([
    (398,0,76),(481,.98,74),(533,2.03,68),(584,4.11,60),(657,8.4,55),
    (721,11.94,56),(745,13.55,60),(763,14.34,65),(775,14.51,68),
    (788,14.1,68),(797,13.22,65),(808,11.05,58),(820,8.61,47),
    (835,5.59,36),(847,2.82,26),(866,1.17,22),(913,0,24)])
lid=Profile([(0,588,596),(99,594,596),(108,581,598),(124,556,602),(139,544,604),
             (170,533,604),(193,531,601),(219,535,593),(244,545,580),
             (259,552,568),(271,557,558)])

# 正面底图的独立配准表。面部曲率和脸型可自由雕刻，眼角、唇缝不会随轮廓发生偏移。
# 行内为头模环号、投影纵坐标、半宽系数、可用皮肤半宽和中线。
registration=Profile([
    (-170,165,.94,107,639),(90,166,.989,130,639),(202,181,1.041,182,639),
    (304,257,1.051,244,639),(400,372,1.054,316,637),(466,463,1.054,366,637),
    (511,511,1.046,383,637),(531,523,1.047,388,637),(563,549,1.048,391,637),
    (604,590,1.054,391,637),(664,662,1.065,377,637),(730,737,1.069,360,638),
    (777,787,1.063,343,640),(816,829,1.058,326,641),(842,857,1.067,305,641) ,
    (904,924,1.093,289,641),(948,970,1.082,270,641),(992,1018,1.084,248,641),
    (1021,1051,1.063,224,641),(1083,1110,1.044,166,640),(1135,1165,1.019,117,638),
    (1164,1190,1.011,51,637)])


def eye_uv(y, distance):
    """眉头、眉峰独立定位，让目光坚定而放松。眼睑和前脸共享同一组定位。"""
    ty,scale,limit,cx=registration(y)
    inner=exp(-((distance-99)/91)**2)
    outer=smooth(distance,148,245)
    brow=exp(-((y-459)/53)**2)
    ty+=(-10.7*inner+2.1*outer-1.8)*brow
    scale+=(.056*inner-.018*outer)*brow
    ty+=1.3*inner*exp(-((y-569)/43)**2)
    ty-=.119*(y-948.)*exp(-((y-948.)/76.)**2-(distance/126.)**2)
    return ty,scale,limit,cx


def relief(x,y):
    """横纵向毫米级软组织形变。纹理没有参与深度计算。"""
    u=abs(x)*PPM
    def g(a,b,w,h):
        return exp(-((u-a)/w)**2-((y-b)/h)**2)
    value=0.
    if 215<y<1090:
        # 眉间、内眼窝、眉弓、颧弓和颊脂垫。
        value+=1.77*g(158,456,148,49)-2.38*g(163,545,139,64)-1.32*g(248,535,123,98)
        value+=2.79*g(226,658,133,118)+1.95*g(192,727,130,122)
        value-=.77*g(322,831,104,128)+.39*g(97,682,69,103)
        value+=.35*g(0,461,79,46)-.32*g(74,480,72,34)
        if 425<y<704 and 28<u<312:
            # 眼球局部曲面与半包覆的上眼皮。眼角退向眼眶，泪阜到外眦略向上倾斜。
            hi,lo=lid(u)
            eye_extent=smooth(u,69,117)*smooth(u,290,233)
            value+=5.1*g(182,565,86,59)+.86*g(174,561,69,38)
            value+=eye_extent*(1.11*exp(-((y-hi+6)/10)**2)-.61*exp(-((y-hi+20)/6)**2)
                               +.79*exp(-((y-lo-2)/11)**2)-.32*exp(-((y-lo-27)/13)**2))
        # 鼻骨、两侧鼻翼软骨和鼻小柱不共用同一椭球，侧面仍能看到鼻孔边缘。
        amp,sz=nose(y)
        value+=amp*exp(-(u/sz)**2)
        value+=3.87*g(62,789,31,37)+1.33*g(67,802,23,24)
        value+=.96*g(0,776,45,35)
        value+=1.68*g(64,742,45,76)-.87*g(94,798,17,36)
        value-=.82*g(45,816,19,11)+.28*g(62,829,26,13)
    if y>700:
        # 唇形由上唇峰、唇沟、下唇和颏唇沟连续形成，远看也是有体积的轮廓。
        value+=2.31*g(0,915,122,85)+.47*g(21,876,15,48)-.32*g(0,885,17,34)
        value-=1.15*g(121,939,31,29)+.72*g(111,885,32,76)
        lip=952-5.5*exp(-((u-34)/21)**2)+3*smooth(u,54,117)
        falloff=exp(-(u/99)**2.18)
        value+=falloff*(3.09*exp(-((y-lip+19)/23)**2)+.57*g(28,918,19,18)
                        -.61*exp(-((y-lip)/5.8)**2)+4.13*exp(-((y-lip-25)/25)**2))
        value-=.97*g(0,1028,84,28)
        value+=2.76*g(0,1091,99,56)
    return value


def orbital_depth(u,y,base):
    """眼窝中轴与面中线接近平行。内眦处接鼻根，外眦渐隐至颧弓。"""
    if u<55 or u>317 or not 459<y<667:
        return base
    hi,lo=lid(u)
    x=(u-181.8)/5.61
    h=(y-565.0)/5.61
    # 角膜中央比眼白略隆起。轮匝肌和上下眼睑落在巩膜前方，眼睑转折保留一条泪沟。
    lens=79.18-.024*x*x-.020*h*h-.108*x-.022*max(0.,x-4.)**2
    lens+=.82*exp(-((x/6.7)**2+(h/6.6)**2))
    lens+=.055*h
    lens+=.83*exp(-((y-hi+5.)/10.)**2)-.54*exp(-((y-hi+21.)/7.)**2)
    lens+=.54*exp(-((y-lo-3.)/10.)**2)-.34*exp(-((y-lo-18.)/7.)**2)
    outside=smooth(u,65.,137.)*smooth(u,313.,231.)
    gate=smooth(y,hi-62.,hi-4.)*smooth(y,lo+51.,lo+1.)
    return mix(base,lens,.94*outside*gate)


def surface(x,y,back=0):
    width,f,b,k,limit,cx=profile(y)
    height=1.497+(1164-y)/PPM+.0051*smooth(y,545,1132)
    cos_a=sqrt(max(0.,1-(x*1000/width)**2))
    z=(b-f)*.5-((b+f)*.5*cos_a**k+relief(x,y)*smooth(cos_a,.04,.51)) if not back else (b-f)*.5+(b+f)*.5*cos_a
    if not back:
        z=-orbital_depth(abs(x)*PPM,y,-z)
        height+=.00193*exp(-((y-792.)/77.)**2-(x/.018)**2)
        height+=.00083*exp(-((y-925.)/77.)**2-(x/.026)**2)
    return V((x,height,z*.001))


def face():
    # 眼、鼻、唇处加密；后脑和头顶减少网格数量。
    rows=[]
    for hi,lo,n in [(1164,1156,3),(1156,1031,11),(1031,897,31),(897,854,6),
                    (854,739,28),(739,651,9),(651,510,34),(510,406,10),
                    (406,183,13),(183,-141,15),(-141,-170,3)]:
        rows.extend(mix(hi,lo,i/n) for i in range(n))
    rows.append(-170)
    front,back=128,22
    def alignment(j):
        if j<=front:
            d=1-j*2/front
            # 面部正面保持均匀采样，两颞渐密使剪影光滑。
            a=1.16*d-.16*d**7
            cut=1153-174*abs(a)**3.42
        else:
            angle=pi*(j-front)/back
            a=-cos(angle)
            cut=979-84*sin(angle)**1.2
        return a,cut
    def point(j,height):
        a,cut=alignment(j)
        y=height if height<844 else mix(844,cut,(height-844)/320)
        radius=profile(y)[0]
        x=radius*clamp(a,-1,1)*.001
        p=surface(x,y,j>front)
        # 颞区使用临近皮肤区域延拓到发际，以防背景和外耳串入面部。
        ty,scale,limit,cx=eye_uv(y,abs(x)*PPM)
        magnitude=abs(x)*PPM*scale
        if magnitude>limit*.801:
            stretch=(magnitude/limit-.801)/.199
            magnitude=limit*(1-.199*exp(-stretch))
            ty+=1.2*sin(stretch*3.9+y*.031)*smooth(stretch,0,.84)
        tx=cx-math.copysign(magnitude,x)
        if j>front:
            edge=math.acos(abs(a))
            tx=mix(tx,465 if a>0 else 809,smooth(edge,.04,.74))
            ty=mix(ty,748,smooth(edge,.05,.75))
        return p,tx,ty

    # 头颈共用下颌的边环；下颏到喉结以三次曲线过渡，在耳后加入胸锁乳突肌的起伏。
    seam=[]
    for j in range(front+back):
        p,tx,ty=point(j,1164)
        d=(p-point(j,1159)[0]).normalized()
        a=atan2(p.x,.009-p.z)
        reach=1.464+.047*(.5-.5*cos(a))
        seam.append((p,d,a,reach,tx,ty))
    def throat(a,h):
        low=smooth(h,1.468,1.386)
        muscle=exp(-((abs(a)-mix(.61,1.57,smooth(h,1.411,1.518)))/.22)**2)
        medial=exp(-(a/.27)**2-((h-1.463)/.022)**2)
        side=.0371+.0225*low+.0022*muscle+.00064*sin(4*a)**2
        depth=.0403+.014*low+.0021*muscle+.0029*medial
        center=.004+.015*smooth(h,1.433,1.526)
        return V((side*sin(a),h,center-depth*cos(a)))
    bottom=22
    def vertex(u,v):
        j=round(u*(front+back))
        k=round(v*(len(rows)-1+bottom))-bottom
        if k>=0:
            p,tx,ty=point(j,rows[k])
            return p,'ffffff',HEAD,(tx/1254,1-ty/1254)
        start,d,a,reach,x0,y0=seam[j]
        t=clamp(-k/11)
        tx=638-(109-20*clamp((-k-11)/11))*sin(a)
        ty=1103+8*clamp((-k-11)/11)
        if k>=-11:
            join=throat(a,reach)
            before=start+d*(.008+.0018*cos(a))
            after=join+Y*(.017+.001*cos(a))+Z*(.002-.002*cos(a))
            q=1-t
            p=start*q**3+before*(3*t*q*q)+after*(3*t*t*q)+join*t**3
            tx=mix(x0,tx,smooth(t))
            ty=mix(y0,ty,smooth(t))
        else:
            h=mix(reach,1.386,(-k-11)/11)
            p=throat(a,h)
        chest=1-smooth(p.y,1.409,1.462)
        head=max(1-t,smooth(p.y,1.466,1.536))
        w=weights('Chest',chest,'Neck',(1-chest)*(1-head),'Head',head)
        return p,'ffffff',w,(tx/1254,1-ty/1254)
    grid(front+back,len(rows)-1+bottom,vertex,'Face',True,cap=True)
    # 下颌环与胸锁乳突肌相接处调整环距，避免前脸网格密、颈部网格疏导致硬折光带。
    part=parts['Face']
    stride=front+back
    for iteration in range(47):
        source=part.pos[:61*stride]
        for i in range(3,60):
            for j in range(stride):
                k=i*stride+j
                p=source[k]
                preserve=smooth(abs(p.x),.023,.043)
                falloff=mix(smooth(i,33,26),smooth(i,59,40),preserve)
                influence=smooth(i,3,14)*falloff*(.24+.76*smooth(p.y,.078,.048))
                prev=i*stride+(j-1)%stride
                ahead=i*stride+(j+1)%stride
                # 耳下连接区域的横向环距差很大。按真实弧长插值，避免短边被长边拉出硬折。
                d0=(p-source[prev]).length
                d1=(p-source[ahead]).length
                lateral=source[prev].lerp(source[ahead],d0/max(1e-8,d0+d1))
                across=(.016+.178*smooth(p.y,.004,.047))*smooth(i,48,25)
                relax=.5*(1-across)*(source[k-stride]+source[k+stride])+across*lateral
                part.pos[k]=p.lerp(relax,.83*influence)
    for _ in range(12):
        source=part.pos[:91*stride]
        for i in range(28,90):
            for j in range(stride):
                k=i*stride+j
                p=source[k]
                influence=smooth(abs(p.x),.041,.055)*smooth(i,28,43)*smooth(i,90,68)
                part.pos[k]=p.lerp((source[k-stride]+source[k+stride])*.5,.78*influence)
    submental(part)
    ramus(part)
    expression(part)


def ramus(part):
    """从下颏到耳根的下颌体见棱，颈部的软组织在下方内收。"""
    for p in part.pos:
        x,d,h=abs(p.x*1000.),p.y*1000.,p.z*1000.
        if not 1450.<h<1580.:
            continue
        ridge=1505.6+.5*(67.-d)+.096*max(0.,x-27.)
        gate=smooth(x,12.,34.)*smooth(d,-23.,9.)*smooth(d,80.,58.)
        across=h-ridge
        roll=4.46*exp(-((across-1.95)/12.5)**2)-2.81*exp(-((across+10.5)/11.3)**2)
        p.x+=math.copysign(.001,p.x)*gate*roll
        p.z-=.0025*gate*exp(-(across/15.)**2)
        chin=smooth(d,24.,58.)*exp(-((h-1503.)/15.6)**2)
        p.z-=.0029*chin
        p.y+=.0024*chin


def expression(part):
    """临敌时眉头微压、唇角收紧。上眼睑保留给眨眼通道。"""
    points=[]
    for p in part.pos:
        x,d,h=1000.*p
        ax=abs(x)
        brow=exp(-((ax-17.)/15.)**2-((h-1622.)/9.)**2)
        brow*=smooth(h,1611.,1618.)*smooth(d,47.,72.)
        corner=exp(-((ax-20.)/7.6)**2-((h-1538.)/7.1)**2)*smooth(d,54.,76.)
        chin=exp(-((h-1528.)/14.)**2-(x/17.)**2)*smooth(d,63.,77.)
        dx=-math.copysign(.91*brow*smooth(ax,2.,11.)+.42*corner,x)
        points.append(p+.001*V((dx,.41*brow-.53*corner-.39*chin,-2.07*brow-.61*corner+.39*chin)))
    part.targets={'Resolve':points}


def submental(part):
    """下颌内缘、舌骨和喉部之间用独立的矢状面控制，避免整片下巴连到衣领。"""
    # 毫米坐标。各行是原纵坐标、向后退的深度和上抬量。
    front=Profile([
        (1404.,0.,0.),(1431.,3.,0.),(1446.,5.1,.6),(1457.,7.2,1.6),
        (1467.,10.9,3.1),(1472.,13.1,4.4),(1476.,14.6,5.8),(1480.,14.8,7.1),
        (1483.7,13.1,7.2),(1487.,9.5,6.7),(1490.,6.2,6.1),(1492.8,3.1,5.0),
        (1495.2,1.2,4.2),(1497.,.1,3.6),(1500.,0.,2.8),(1510.,0.,1.),(1522.,0.,0.)])
    def ramp(offset,width):
        return .5*(offset+sqrt(offset**2+width**2))

    for p in part.pos:
        h,d,x=1000*p.z,1000*p.y,1000*abs(p.x)
        if not 1404. < h < 1576.:
            continue
        retreat,rise=front(h)
        forward=smooth(d,-25.,55.)
        p.y-=.001*retreat*forward
        p.z+=.001*rise*forward
        # 下颌角从耳下往前下方倾斜。耳后曲面延展到颈窝，避免同一高度处骤然转折。
        side=smooth(h,1433.,1476.)*smooth(h,1575.,1550.)*smooth(d,-55.,-22.)*smooth(d,48.,13.)
        side*=smooth(x,0.,18.)
        if side>0:
            plane=h+.194*d
            width=36.8+.55*ramp(plane-1509.,9.)+.12*ramp(plane-1518.,10.)
            width-=.355*ramp(plane-1541.,15.)+.006*d*d
            p.x=math.copysign(.001*mix(x,width,side),p.x)
        # 下颌壳向耳垂上提，颌骨下方轻微收窄，保留侧逆光的折线。
        ridge=1500.3+.56*(65.-d)+.126*max(0.,x-26.)
        w=smooth(x,11.,35.)*smooth(d,-17.,18.)*smooth(d,78.,65.)
        p.x*=1.-.034*w*exp(-((h-ridge+8.)/11.6)**2)
        p.z+=.0037*w*exp(-((h-ridge)/26.)**2)+.0021*exp(-((h-1500.)/17.)**2)*smooth(d,33.,71.)
        p.y-=.0081*exp(-((h-1478.)/23.)**2)*smooth(d,-15.,39.)
        # 颈侧收在下颌内缘，下颌角向外撑起，柔化下巴到喉部的转折。
        muscle=smooth(x,14,38)*smooth(d,-8,21)*smooth(d,66,30)
        p.x+=math.copysign(.0024*muscle*exp(-((h+.43*d-1541.)/15.1)**2),p.x)

    stride=150
    for _ in range(12):
        ps=part.pos[:stride*36]
        for j in range(9*stride,32*stride):
            p=ps[j]
            t=smooth(p.z,1.458,1.482)*smooth(p.z,1.535,1.503)
            if t<.0001:
                continue
            a,b=ps[j-stride],ps[j+stride]
            d0=(a-p).length
            d1=(b-p).length
            target=a.lerp(b,d0/max(.000001,d0+d1))
            p=p.lerp(target,.38*t)
            part.pos[j]=p


def ear(s):
    # 以毫米构造连续封闭的耳廓，轮缘绕过耳舟延至耳垂，避免拼接圆管留下硬接缝。
    base=V((s*.0743,1.5864,-.007))
    a=V((s*.409,0,.912))
    normal=V((s*.912,0,-.409))

    def at(u,v,d):
        return base+.001*(u*a+(v-.112*u)*Y+d*normal)

    # 对耳轮自耳垂向上，进入耳甲上缘后分为前后两脚。
    fold=Profile([(-18.,-1.4),(-13.,2.3),(-8.,5.1),(.2,6.6),
                  (6.,5.8),(10.,3.7),(12.,.5),(13.,-3.2),(14.,-8.1)])

    def relief(x,y,r):
        def g(a,b,w,h):
            return exp(-((x-a)/w)**2-((y-b)/h)**2)

        helix=exp(-((r-.839)/.135)**2)*smooth(y,-22.,-12.)*smooth(x+.47*y,-14.,-6.)
        strip=smooth(y,-18.,-11.)*smooth(y,15.,11.)
        ridge=exp(-((x-fold(y)[0])/2.94)**2)*strip
        fork=g(1.5+.48*(y-13.),15.,2.49,5.74)
        fork+=g(-.9-.82*(y-12.),12.,3.51,2.94)
        root=g(-7.-.58*(y-7.),7.,3.83,3.48)
        concha=g(-2.,-2.,6.84,9.22)
        canal=g(-4.2,-3.,3.64,4.48)
        tragus=g(-8.4+.11*y,-4.,3.64,6.25)
        antitragus=g(-1.47+.44*(y+11.),-11.3,3.58,3.25)
        lobe=g(-1.3,-20.,8.95,9.48)
        d=3.76+1.57*r*r+4.63*helix+3.92*ridge+2.33*fork+2.42*root
        d+=-1.37*concha-.56*canal+5.36*tragus+2.35*antitragus+3.96*lobe
        c=lerp_col('864138','dca081',clamp(.28+.064*(d-3.)-.35*concha-.39*canal+.091*helix))
        c=lerp_col(c,'da9073',.43*lobe+.15*root)
        return d,c

    def body(u,v):
        t=tau*u
        if v<=.75:
            r=.009+.991*v/.75
        else:
            r=1.-.988*((v-.75)/.25)**1.48
        w=mix(10.74,15.72,.5+.5*sin(t))
        x=w*cos(t)*r
        y=27.62*sin(t)*r
        x+=.113*y
        x-=.91*exp(-((x+11.)/4.)**2-((y+3.)/4.)**2)
        d,c=relief(x,y,r)
        if v<=.75:
            d-=3.25*smooth(r,.907,1.035)
        else:
            d=3.24-12.55*sqrt(1-r*r)
            c=lerp_col('b56951','d48e78',r*r)
        return at(x,y,d),c,HEAD

    grid(50,32,body,'Skin',True,flip=s<0,cap=True)
    earring=at(-3.2,-21.7,9.2)
    # 小耳钉、两枚扣环与底部渐圆的青玉坠。
    def stud(u,v):
        angle=tau*u
        h=cos(pi*(.006+.988*v))
        radius=.0035*sqrt(1.-h*h)
        offset=radius*(cos(angle)*a+sin(angle)*Y)
        return earring+offset+h*.003*normal,lerp_col(BRASS,GLINT,.59+.32*h),HEAD

    grid(12,8,stud,'Bronze',True,flip=s<0,cap=True)
    for j in range(2):
        direction=normal if j==0 else a
        pos=earring-Y*(.00414+j*.0031)
        loop_trim(lambda t:pos+.00132*direction*cos(t*tau)+.00246*Y*sin(t*tau),
                  HEAD,.00043,GILT,14,'Bronze')
    jade=earring-Y*.0129
    def pendant(u,v):
        phase=tau*u
        along=.006+.988*v
        h=cos(pi*along)
        r=.00251*sinp(along)*(1-.36*h)
        p=jade+V((r*cos(phase),h*.00491,-r*sin(phase)))
        l=.52+.21*cos(phase+.81)+.16*sin(4.27*phase+9*along)+.26*h
        color=lerp_col('4d9086','c9e6cf',l) if v>.18 else GILT
        return p,color,HEAD

    grid(12,10,pendant,'Bronze',True,flip=True,cap=True)


def cornea(s):
    """角膜面片从内眦到外眦贴着眼眶走，独立于眉骨、眼睑与眨眼形态。

    纵向坐标是上睑到下睑的距离比例，游戏着色时用来计算闭眼、泪液和睑下阴影。
    保留顶点色，脱离网页打开 Blender 文件也能看见巩膜、虹膜和瞳孔。
    """
    def window(u,v):
        r=mix(103.4,265.8,u)
        hi,lo=lid(r)
        y=mix(hi+.35,lo-.58,v)
        p=surface(s*r/PPM,y)
        x,h=(r-182.5)/5.61,(y-564.5)/5.61
        radius=sqrt(x*x+h*h)/6.
        # 与头模使用同一个参数面，边缘浅埋，中心只有亚毫米级隆起。留足闭眼余量。
        p.z-=(.00017+.00018*exp(-radius**2))*smooth(u,-.008,.084)*smooth(u,1.008,.91)
        sclerotic=lerp_col('b07568','e9d8cc',sinp(u)**.38*mix(.61,1.,v))
        iris=lerp_col('2e1917','8d5334',smooth(v,.1,.77))
        iris=lerp_col(iris,'271419',smooth(radius,.76,.99))
        iris=lerp_col('100c0f',iris,smooth(radius,.35,.45))
        c=lerp_col(iris,sclerotic,smooth(radius,.94,1.04))
        return p,c,HEAD,(u,1.-v)
    grid(60,23,window,'Cornea',flip=s<0)


def eyelid(s):
    # 让眼睑沿着眼球的弧度下滑。增加半闭的中间形态，避免线性混合途中过于贴近角膜。
    part=parts['Lid']
    if not hasattr(part,'targets'):
        part.targets={'Half':[], 'Closed':[]}

    def skin(u,v):
        r=mix(96,273,u)
        x=s*r/PPM
        hi,lo=lid(r)
        cover=smooth(u,0,.094)*smooth(u,1,.903)
        top=hi-27
        end=hi+2
        ring=round(v*11)
        t=min(ring/9,1)

        def shape(amount):
            h=mix(top,mix(end,lo+7.2*cover,amount),t)
            p=surface(x,h)
            lift=-.00039+.00097*smooth(t,0,.53)+.00084*amount
            # 上端埋入眉骨，只有睑板主体离开面部表面，避免外眼角留下硬边。
            lift=mix(-.00021,lift,smooth(t,.0,.293))
            p.z-=lift*cover
            if ring>9:
                # 上睑边缘略翘的睫毛，靠近外眦时变长。
                amount_out=(ring-9)/2
                d=(.00032+.00115*u)*amount_out*cover
                p.z-=d
                p.x+=s*d*.50
                p.y+=d*(.39-.83*amount)
            return p

        part.targets['Half'].append(human(*shape(.5)))
        part.targets['Closed'].append(human(*shape(1.)))
        ty,scale,_,cx=eye_uv(mix(top,end,t),r)
        tx=cx-s*r*scale
        return shape(0),'ffffff',HEAD,(tx/1254,1-ty/1254)
    grid(57,11,skin,'Lid',flip=s<0)
    part=parts['Lash']
    if not hasattr(part,'targets'):
        part.targets={'Half':[], 'Closed':[]}
    # 睫毛根部随上睑一同绕过角膜。由内眼角向外加长，末梢顺眼尾方向抬起。
    for i in range(43):
        u=.125+.833*(i+.37*sin(17*i))/42
        r=mix(96,273,u)
        hi,lo=lid(r)
        reach=(.00131+.0049*sinp(.69*u)**1.6)*(.82+.176*cos(14.5*i))
        side=(.000335+.000066*sin(i*1.7))*sinp(u)**.4
        curl=.18+.18*sin(2*i)

        def lash(a,v):
            def shape(amount):
                h=mix(hi+1,lo+5,amount)
                p=surface(s*r/PPM,h)
                p.z-=.00054+.00079*amount+reach*v
                p.x+=s*(reach*v*(u*.96+curl-.32)+side*(2*a-1)*(1-.45*v))
                p.y+=reach*v*(.11+.71*v+.11*sin(i)-1.5*amount)
                return p

            part.targets['Half'].append(human(*shape(.5)))
            part.targets['Closed'].append(human(*shape(1.)))
            return shape(0),'271519',HEAD,(.045+.405*a,1.-v)
        grid(1,4,lash,'Lash',flip=s<0)

    # 下睫毛比上睫毛更浅、更短；根部依附下睑，眨眼时保留在原位。
    for i in range(24):
        u=.214+.721*(i+.34*sin(3.31*i+1.33*s))/23
        r=mix(96.,273.,u)
        _,lo=lid(r)
        root=surface(s*r/PPM,lo+3.8)
        length=(.00065+.0024*sinp(.86*u)**1.41)*(.83+.18*sin(13.1*i))
        def lower(a,t):
            p=root.copy()
            p.x+=s*(length*t*(u-.32+.16*cos(i*4))+.000243*(2*a-1)*(1.-.41*t))
            p.y-=length*t*(.72+.31*t+.19*cos(i*1.7))
            p.z-=.00022+length*t*(.93+.73*t)
            for key in part.targets:
                part.targets[key].append(human(*p))
            return p,'522c24',HEAD,(.55+.405*a,1.-t)
        grid(1,3,lower,'Lash',flip=s<0)


def head():
    face()
    for _,s in sign_pairs():
        ear(s)
        cornea(s)
        eyelid(s)
    random.seed(20261220)

