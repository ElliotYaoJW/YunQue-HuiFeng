"""梳理高马尾。随骨骼变形的发束采用顺丝方向的局部 UV 和相互错开的飞发。"""
from sculpt import *

DARK='15131b'
MIDDLE='30262c'
BRIGHT='7f625e'
b='Head'
skull=V((.0,1.624,.004))
tip=V((.0,1.719,.096))
anchor=V((.0,.753,.660)).normalized()


def bind(prefix,t):
    k=clamp(t*3.45,0.,3.)
    j=min(int(k),2)
    return hinge(prefix+str(j),prefix+str(j+1),smooth(k-j))


def radius(v):
    return (.089*v.x,.119*v.y,.104*v.z)


def cap(a,v,lift=0):
    """发旋处收紧正交截面，沿头骨由鬓边向马尾发根过渡。"""
    edge=1.589+.085*cos(a)-.0021*exp(-((a+.046)/.23)**2)
    edge+=.025*exp(-((abs(a)-1.528)/.339)**2)+.00091*sin(8*a)
    theta=math.asin(clamp((edge-1.624)/.119,-.96,.96))
    th=a+.045*sinp(v)*sin(a*3+1.3)+.016*sin(7*v)*sin(2*a)
    root=V((sin(th)*cos(theta),sin(theta),-cos(th)*cos(theta)))
    span=math.acos(clamp(root.dot(anchor),-.999,.999))
    radial=(root*sin((1-v)*span)+anchor*sin(v*span))/sin(span)
    wave=(.0011*sin(a*24+2*v)+.00048*sin(37*a-v*5))*(1-v**2)
    indent=.014*smooth(cos(a),.27,.94)*(1-smooth(v,0,.225))
    indent+=.009*smooth(abs(a),1.69,2.21)*smooth(v,.165,0.)
    # 额角相邻大束都从皮下起弧，侧逆光时也不会在太阳穴上留下三角形截面。
    indent+=.0098*exp(-((abs(a)-.774)/.355)**2)*smooth(v,.172,0.)
    # 耳后的发脚收进耳轮以内。避免侧面把外耳截成一条竖边。
    indent+=.012*exp(-((abs(a)-1.704)/.249)**2)*smooth(v,.18,0.)
    # 后掠的侧发越过头顶之前略微贴紧头骨。让最外层细发统一朝向发结。
    indent+=.0035*smooth(radial.y,.51,.86)*smooth(radial.z,-.25,.16)*smooth(radial.z,.83,.46)
    # 这段是内层由侧向上走的梳向。压到两道斜发束以下，逆光下才不会露出竖向切口。
    crown=smooth(abs(radial.x),.3,.54)*smooth(radial.y,.34,.67)
    inset=crown*smooth(radial.z,-.785,-.455)*smooth(radial.z,.71,.39)
    p=skull+V(radius(radial))+radial*(wave+lift-indent-.0086*inset)
    # 发结在后脑偏上方。前半段拱起自然的发量，后段收拢，不露出发带下的空隙。
    p.z+=.0038*smooth(v,.36,.84)
    p.y+=.003*sinp(v)*smooth(cos(a),.19,.94)
    p=p.lerp(tip,smooth(v,.76,1.)*.86)
    return p


def hairline_height(x):
    a=(x+.0026)/.061
    u=min(1.,abs(a))
    return 1.661+.0042*sin(4.21*u)-.022*u**3.3-.0014*exp(-(a/.187)**2)+.0015*sin(a*5.1)


def bundled(path,width,depth,hue,w=b,n=23,m=8,side=None,loose=False,root=.03,taper=.68):
    """用平行移动的截面沿发束建立弧面，避免侧向法线在大角度转折处翻面。"""
    pts=catmull(path,n)
    frames=[]
    for i,p in enumerate(pts):
        d=(pts[min(i+1,n)]-pts[max(0,i-1)]).normalized()
        if side is None:
            soft=(p-skull).normalized()
            a=soft.cross(d).normalized()
            if a.length<.01:
                a=d.orthogonal().normalized()
            if frames:
                previous=frames[-1][0]
                if a.dot(previous)<0:
                    a=-a
                # 接近发旋时径向与切线可能近似平行。先平行搬运上一截面，再向外法线靠拢。
                moved=d.cross(previous).cross(d).normalized()
                a=moved.lerp(a,.51).normalized()
        else:
            ref=frames[-1][0] if frames else side
            a=d.cross(ref).cross(d).normalized()
        frames.append((a,d.cross(a)))
    u0,v0=random.random(),random.random()
    travel=sum((p-q).length for p,q in zip(pts,pts[1:]))
    def strand(u,v):
        j=round(n*v)
        a,g=frames[j]
        amp=(root+(1-root)*sinp(.856*v)**.52)
        amp*=1-.989*smooth(v,taper if loose else .79,1)
        amp*=1+.086*sin(15*v+u0*7)
        # 数条相邻发束互相遮叠。窄部的受光追随弧端，不把侧面画成笔直的反光条。
        angle=tau*u-(pi*.5 if side is not None else 0.)
        p=pts[j]+amp*(width*cos(angle)*a+depth*(sin(angle)+.063*sin(5*angle+v*3))*g)
        c=tint(hue,(.54+.56*sinp(.06+.88*v))*(1+.12*cos(2*angle+v*5)))
        return p,c,num(w,v),(u0+u*(width*4.5/.169),v0+v*(travel/.31))
    grid(m,n,strand,'Hair')


def wisp(path,w=b,r=.00035,c=MIDDLE,n=16,axis=None):
    """用宽于真实发丝的透明带保存亚像素覆盖率，避免暗色三角管在小头像上闪成黑点。"""
    points=catmull(path,n)
    tangents=[]
    for i,p in enumerate(points):
        length=(points[min(i+1,n)]-points[max(i-1,0)]).normalized()
        normal=(p-skull).normalized() if axis is None else axis
        tangent=normal.cross(length)
        if tangent.length<.04:
            tangent=length.orthogonal()
        tangent.normalize()
        if i:
            last=tangents[-1]
            if tangent.dot(last)<0:
                tangent=-tangent
            tangent=last.lerp(tangent,.45)
            tangent=length.cross(tangent).cross(length).normalized()
        tangents.append(tangent)
    def strip(u,v):
        j=round(n*v)
        width=(.00085+1.86*r)*(.61+.39*sinp(v))
        p=points[j]+tangents[j]*width*(2*u-1)
        return p,c,num(w,v),(.5125+.1*u,1-v )
    grid(1,n,strip,'Fibers')


def veil(path,r,w=b,n=25,direction=None):
    """极薄的扇状发片补足束间透光，纹理梳向和发片切线一致。"""
    points=catmull(path,n)
    frames=[]
    for i,p in enumerate(points):
        along=(points[min(i+1,n)]-points[max(0,i-1)]).normalized()
        if direction is None:
            tangent=(p-skull).cross(along).normalized()
        else:
            tangent=along.cross(direction).cross(along).normalized()
        if frames:
            last=frames[-1]
            if tangent.dot(last)<0:
                tangent=-tangent
            moved=along.cross(last).cross(along).normalized()
            tangent=moved.lerp(tangent,.44).normalized()
        frames.append(tangent)
    shade=lerp_col('100e14','332329',random.random())
    origin=.021+.082*random.random()
    def strip(u,v):
        i=round(v*n)
        l=r*(.12+.88*sinp(.051+.858*v)**.71)
        if w!=b and points[0].z>.081:
            l*=.29+.71*smooth(v,.218,.454)
        p=points[i]+frames[i]*(l*(2*u-1))
        return p,shade,num(w,v),(.384*u+origin,1-v)
    grid(2,n,strip,'Fibers')


def scalp():
    from face import surface
    def vertex(u,v):
        a=(1-2*u)*pi
        p=cap(a,v*.999)
        return p,tint(DARK,.87+.15*sin(a*19+v)),b,(u*3.51,v*.86)
    grid(132,28,vertex,'Hair')

    # 每一排发根先贴额骨，再沿弧面离开，越往外侧越服贴。
    def hairline(u,v):
        x0=.057*(u*2-1)-.0026
        x=x0*(1+.165*v)+v*.012*math.tanh((x0+.004)*118)
        y=hairline_height(x0)-.0064+.027*v+.00043*sin(243*x0+v)
        p=surface(clamp(x,-.068,.068),1164-(y-1.497)*5610)
        z=p.z-.00082-.016*smooth(v,.12,1.09)
        return V((x,y,z)),lerp_col('493532','211921',smooth(v,.08,.46)),b,(.626+.373*u,1-v)
    grid(77,13,hairline,'Fibers')
    # 额正中的底层发根沿着头皮向后长。对两侧偏分施加不同的张力，分界处可见细缝。
    def undercut(u,v):
        side=2.*u-1.
        x=-.0026+.021*side*(1.+v*.57)+.0013*v+.00046*sin(8.*v)
        y0=hairline_height(x)
        y=y0+.001+.062*v+.002*cos(side*6.3)*v
        p=surface(x,1164-(y-1.497)*5610)
        arch=.0083*smooth(v,.0,.36)+.0031*sinp(v)
        gap=exp(-((side-.021*sin(9.*v))/.113)**2)
        z=p.z+.0029-arch+.0021*gap+.0006*cos(26.*side+v*7.)
        color=lerp_col('191620','392723',(.31+.61*gap)*(1.-.7*v))
        return V((x,y,z)),color,b,(.217*u,.25*v)
    grid(32,18,undercut,'Hair')

    # 发顶、两侧和后颈按梳理方向分区，鬓角的发流沿耳廓绕上去。
    for i in range(40):
        a=tau*((i+random.uniform(-.22,.22))/40-.5)
        if abs(a)<.58:
            continue
        depth=random.uniform(.0017,.0033)
        phase=random.random()*tau
        path=[]
        for j in range(10):
            t=j/9
            sweep=.041*sin(6*t+phase)*sinp(t)+.094*sin(a)*sinp(t)
            h=.0029*sinp(t)**.52+.0016*sin(7*t+phase)
            path.append(cap(a+sweep,t,h))
        hue=lerp_col(DARK,MIDDLE,.14+.58*random.random())
        bundled(path,random.uniform(.011,.017),depth,hue,n=25,m=8,root=.065)
        veil([p+(p-skull).normalized()*(depth+.0019) for p in path],.0122,n=22)
        if i%2==0:
            wisp([p+(p-skull).normalized()*(depth+.0038) for p in path],r=.00038,c=BRIGHT,n=24)

    for side,s in sign_pairs():
        bias=.003 if s<0 else 0.
        # 内层沿偏分缝向两边翻出，颅顶自然蓬松。发结处始终保留同一梳向。
        for i in range(10):
            k=i/9
            d=.0017*random.uniform(-1.,1.)
            path=[(-.003+s*.004,1.676+.016*(1-k),-.064+.012*(1-k)),
                  (-.003+s*(.004+.011*k),1.693-.009*k,-.079-.012*k),
                  (s*(.008+.024*k),1.713-.021*k,-.078-.018*k+d),
                  (s*(.013+.036*k),1.735-.036*k,-.057-.012*k),
                  (s*(.011+.059*k),1.749-.046*k+d,-.021),
                  (s*(.012+.063*k),1.749-.049*k+d,.014),
                  (s*(.011+.057*k),1.739-.037*k,.046),
                  (s*(.007+.037*k),1.726-.023*k,.073),tip]
            shade=lerp_col(DARK,MIDDLE,.12+.68*random.random())
            bundled(path,.0107+.004*random.random(),.0044+.0011*random.random(),
                    shade,n=34,m=9,root=.016)
            front=[V(p)+(V(p)-skull).normalized()*(.0053+.0009*sin(i+2*j))
                   for j,p in enumerate(path)]
            veil(front,.0136,n=27)
            if i%2==0:
                wisp(front,c=lerp_col(MIDDLE,BRIGHT,.42),r=.00045,n=25)

        # 侧面从前额经耳上后掠，分成与颅骨贴合的大束和两层窄纤维。
        for i in range(10):
            k=i/9
            q=.003*sin(2.61*i+s)
            path=[(-.003+s*.002,1.68+.004*k,-.072),
                  (-.004+s*.012,1.681+.013*k,-.09-.002*k),
                  (s*.029,1.677+.019*k+bias,-.094+.003*k+.0012*cos(i)),
                  (s*(.054+.004*k),1.653+.038*k+bias+q,-.073-.003*k),
                  (s*(.074+.004*k+q),1.635+.051*k-q,-.045),
                  (s*(.085+.001*k),1.625+.055*k+q,-.017),
                  (s*(.086-.004*k),1.627+.055*k+.0022*cos(i),.01),
                  (s*(.078-.007*k),1.638+.055*k,.042),
                  (s*(.061-.006*k+.003*sin(i*.82)),1.661+.04*k,.068),
                  (s*(.031-.004*k),1.691+.025*k,.087),tip]
            hue=lerp_col(DARK,MIDDLE,.1+.68*random.random())
            bundled(path,.0096+.00195*abs(cos(i)),.0031+.001*random.random(),
                    hue,n=42,m=9,root=.018)
            lift=.0046+random.random()*.0022
            edge=[V(p)+(V(p)-skull).normalized()*(lift+.0015*sin(2.71*j+i))
                  for j,p in enumerate(path)]
            veil(edge,.0121,n=44,direction=Y)
            wisp(edge,r=.00029,c=lerp_col(MIDDLE,BRIGHT,.38),n=47)

        temple(side,s)
        feather(s)
        # 从鬓角上方接到发结的斜向梳理，覆盖梳向交界处。交错薄层让发缝随视角变化。
        saved=random.getstate()
        for i in range(6):
            k=i/5
            path=[(.012*s,1.692,-.09),(.041*s,1.694+.018*k,-.087+.018*k),
                  (s*(.065-.011*k),1.686+.033*k,-.063+.012*k),
                  (s*(.081-.023*k),1.68+.041*k,-.032),
                  (s*(.084-.028*k),1.676+.044*k,.002),
                  (s*(.083-.036*k),1.678+.047*k,.034),
                  (s*(.072-.036*k),1.688+.04*k,.06),
                  (s*(.048-.025*k),1.703+.027*k,.081),tip]
            arc=[V(p)+V((.0013*s*cos(i+j),.003*sin(2.9*i+.53*j),.0021*sin(i+j))) for j,p in enumerate(path)]
            veil(arc,.0103,n=28)
            wisp(arc,c=lerp_col(MIDDLE,BRIGHT,.28+sin(i)*.23),r=.00035,n=25)
        random.setstate(saved)
    # 分缝在头顶以下合流，弧顶几束低发衔接两侧，不留通向红绸的直缝。
    seed=random.getstate()
    for j in range(5):
        s=j/4-.5
        path=[(.004*s,1.723,-.056),(.018*s-.0014,1.74,-.042),
              (.021*s,1.751+sin(j)*.0014,-.011),(.019*s,1.749,.024),
              (.011*s,1.737,.059),(.008*s,1.721,.089)]
        bundled(path,.011,.0034,lerp_col(DARK,MIDDLE,j*.136),n=24,m=7,side=X,root=.38)
        veil([V(p)+Y*.0048 for p in path],.009,n=22,direction=X)
    random.setstate(seed)
    # 实体发根在同一条连续的柔和分缝下方埋入头皮，细绒发承担深浅过渡。
    for p in parts['Hair'].pos:
        if p.z>1.624 and p.y>.067 and abs(p.x+.003)<.034:
            h=hairline_height(p.x)
            edge=smooth(abs(p.x+.003),.034,.021)
            depth=smooth(p.z,h+.001,h+.017)
            mask=edge*(1-depth)
            if mask>.0001:
                skull_z=-surface(p.x,1164-(p.z-1.497)*5610).z
                p.y=mix(p.y,min(p.y,skull_z-.0017),mask)
                p.z+=max(0.,h+.008-p.z)*mask


def temple(side,s):
    name='Temple'+side
    def weight(t):
        return hinge(b,name,smooth(t,.48,.82))
    # 前额主束在眼角上方分岔。一侧从耳前绕向下颌，另一侧卷向外，留出眼窝。
    for i in range(5):
        k=i*.25
        bias=.0028*sin(i*2.1+s)
        near=s>0
        path=[(-.004+s*.002,1.674+.006*k,-.076),
              (s*.013-.003,1.686+.006*k,-.095),
              (s*.031-.003,1.68+.008*k+bias,-.098),
              (s*(.037+.01*k),1.654+.015*k,-.095+.004*k),
              (s*(.05+.012*k),1.626+.017*k+bias,-.08-.002*k),
              (s*(.061+.011*k),1.604+.017*k,-.068+.004*k),
              (s*(.073+.004*k),1.582+.011*k,-.05+.011*k),
              (s*(.072+.006*k),1.561+.01*k,-.037+.016*k),
              (s*(.066+.005*k),1.531+bias,-.038+.012*k),
              (s*(.059+.004*k),1.505+bias,-.051+.011*k)]
        if near:
            path[3]=(s*(.040+.012*k),1.655+.016*k,-.096+.005*k)
            path[4]=(s*(.056+.013*k),1.626+.020*k+bias,-.081+.008*k)
            path[5]=(s*(.069+.009*k),1.607+.018*k,-.054+.012*k)
            path[6]=(s*(.079+.004*k),1.591+.014*k,-.037+.019*k)
            path[7]=(s*(.074+.007*k),1.565+.01*k,-.026+.019*k)
        if i in (2,4):
            path=path[:5]+[(s*.066,1.611+.008*k,-.053),
                           (s*.071,1.596,-.033),(s*.083,1.585,-.012)]
        if not near:
            path[2]=(s*.038,1.679+.008*k,-.098+.002*k)
            path[3]=(s*(.047+.009*k),1.654+.014*k,-.094)
            path[4]=(s*(.058+.013*k),1.623+.015*k,-.084)
            path[5]=(s*(.064+.009*k),1.598+.014*k,-.068)
            if i in (0,1,3):
                path[6]=(s*(.073+.007*k),1.572,-.064)
                path[7]=(s*(.071+.007*k),1.552,-.064)
                path[8]=(s*(.059+.011*k),1.514,-.076)
                path[9]=(s*(.062+.004*k),1.488+bias,-.068)
        if i in (1,3,4):
            # 实束收在柔软发丝内部；末端只有半透明头发，避免短黑杆悬在脸前。
            core=path[:7] if near else path[:6]
            bundled(core,.0034+.0008*i,.0022,lerp_col(DARK,MIDDLE,.14*i),
                    lambda t:weight((.705 if near else .58)*t),n=32,m=7,loose=True,taper=.42,root=.02)
            if not near:
                wisp(path,weight,.00193,'38242b',n=44,axis=Z)
        normal=V((s*.70,0,.71)).normalized()
        for j in range(4):
            fringe=[]
            for m,p in enumerate(path):
                t=m/(len(path)-1)
                dx=(.0033+.0006*j)*sin(t*8+j*1.9+i)*sinp(t*.77)
                fringe.append(V(p)+V((s*dx,.0024*cos(j+12*t),-.003-.0017*sin(j+7*t))))
            if near and (j==3 or (j==1 and i in (0,2))):
                random.random()
                random.random()
            else:
                veil(fringe,.0067-.0011*j,weight,n=38,direction=normal)
        for j in range(5):
            amt=.003+.0007*j
            shift=random.random()*tau
            edge=[V(p)+V((s*amt*sin(m*.91+shift),.004*sin(m*.74+shift),
                          -.006+.003*sin(m*1.01+shift))) for m,p in enumerate(path)]
            tint=lerp_col(DARK,MIDDLE,random.random())
            if near and j in (2,4):
                continue
            wisp(edge,weight,c=tint,r=.00017+.000109*j,n=36)

    tracery(s,weight)
    # 眼尾的一绺有独立的弧线，斜过颧骨，随转头轻轻离开脸颊。
    guide=[(-.003,1.675,-.079),(.013*s,1.68,-.095),(.026*s,1.667,-.098),
           (.035*s,1.643,-.097),(.052*s,1.617,-.083),(.062*s,1.589,-.069),
           (.071*s,1.578,-.058),(.082*s,1.56,-.035),(.085*s,1.541,-.023),(.078*s,1.513,-.029)]
    if s<0:
        guide=[(s*.012,1.686,-.094),(s*.038,1.682,-.112),(s*.058,1.66,-.113),
               (s*.077,1.631,-.099),(s*.084,1.604,-.096),(s*.08,1.581,-.087),
               (s*.073,1.556,-.087),(s*.051,1.533,-.087),(s*.042,1.507,-.076),(s*.053,1.469,-.071)]
    for j in range(5):
        v=j*1.43
        path=[V(p)+V((s*.0029*sin(v+.72*i),.003*cos(v+.87*i),.0037*sin(i*.7+v)))
              for i,p in enumerate(guide)]
        if j<1:
            veil(path,.00568 if s<0 else .00182,weight,38,V((s*.78,0,.55)))
        elif s<0 and j==3:
            seed=random.getstate()
            veil(path,.00519,weight,38,V((s*.78,0,.55)))
            random.setstate(seed)
        if s<0 or j in (1,2):
            wisp(path,weight,r=.000219+.000156*cos(v),c=lerp_col(DARK,MIDDLE,.58),n=40)

    # 几束鬓边弧线越过耳轮，贴合颌角的发丝随颊侧骨轻动。
    ear=[(.038*s,1.679,-.083),(.062*s,1.652,-.081),(.078*s,1.613,-.058),
         (.088*s,1.599,-.028),(.095*s,1.586,.004),(.097*s,1.569,.028),
         (.094*s,1.549,.041),(.098*s,1.527,.044),(.092*s,1.51,.029)]
    for i in range(8):
        lift=.012*cos(i*5.13+s)
        path=[V(p)+V((.0035*s*sin(j+.72*i),lift+.0077*sin(i+j),.0058*cos(i+.65*j))) for j,p in enumerate(ear)]
        if i==1:
            veil(path,.0027,weight,39,direction=Y)
        if i in (0,3):
            wisp(path,weight,c=lerp_col(DARK,MIDDLE,.093*i),r=.00018+.00008*cos(i*2),n=39)


def tracery(s,weight):
    """从分缝到耳根、发鬓和发尾的三个深度。侧逆光下保留发束之间的细小空隙。"""
    seed=random.getstate()
    path=[(-.003,1.686,-.088),(.016*s,1.691,-.103),(.037*s,1.683,-.097),
          (.052*s,1.659,-.089),(.069*s,1.642,-.071),(.081*s,1.63,-.044),
          (.087*s,1.624,-.017),(.092*s,1.621,.006),(.091*s,1.625,.027),
          (.083*s,1.634,.049),(.065*s,1.654,.071),(.039*s,1.69,.081)]
    for j in range(5):
        points=[V(p)+V((s*.002*sin(i+j),-.0021*j+.0039*sin(.973*i+j*.51),.004*cos(.73*i+j)))
                for i,p in enumerate(path)]
        if j<2:
            veil(points,.0078,n=33,direction=Y)
        wisp(points,c=lerp_col(MIDDLE,BRIGHT,j*.21),r=.00048-.000034*j,n=33)
    # 竖直的鬓角贴合耳前的皮肤，其余碎发从耳垂下方轻轻向外卷起。
    fringe=[(.056*s,1.657,-.071),(.072*s,1.631,-.053),(.079*s,1.616,-.028),
            (.079*s,1.591,-.03),(.075*s,1.571,-.033),(.069*s,1.554,-.041),
            (.071*s,1.538,-.046),(.089*s,1.516,-.035),(.093*s,1.496,-.042)]
    for j in range(6):
        pts=[V(p)+V((s*.002*sin(.74*i+j),.003*j+.0038*sin(.91*i+j),.0055*cos(.61*i+j)))
             for i,p in enumerate(fringe)]
        if j in (0,4):
            veil(pts,.0046,weight,28,direction=Z)
        wisp(pts,weight,r=.00046-.000036*j,c=lerp_col(DARK,MIDDLE,.19*j),n=29)
    # 留出轻盈的飘发，向后掠过耳廓。末端逐级变细，避免和后脑实体发束并在一起。
    stray=[(.033*s,1.684,-.098),(.064*s,1.655,-.085),(.081*s,1.631,-.058),
           (.092*s,1.621,-.024),(.103*s,1.613,.011),(.109*s,1.598,.037),
           (.108*s,1.581,.051),(.103*s,1.565,.044),(.099*s,1.554,.023)]
    for j in range(2):
        line=[V(p)+V((s*.004*sin(.8*i+.78*j),.008*cos(.85*i+.61*j),.009*sin(.89*i+j)))
              for i,p in enumerate(stray)]
        line=[p+sinp(i/9)*V((.004*s*j,-.013*j,.009*j)) for i,p in enumerate(line)]
        wisp(line,weight,r=.00018-.000014*j,c=lerp_col(MIDDLE,BRIGHT,.33-.113*j),n=41,axis=Z)
    random.setstate(seed)


def feather(s):
    # 沿着偏分缝梳出有疏密变化的婴儿发，避免一排锯齿状的饱和黑线。
    from face import surface
    for i in range(26):
        x0=-.003+s*random.uniform(.001,.044)
        h=hairline_height(x0)+random.uniform(-.004,.004)
        p=surface(x0,1164-(h-1.497)*5610)
        lift=random.uniform(.003,.018)
        curve=[p-Z*.00091,(x0+s*.002,h+.006,p.z-.002),
               (x0+s*.008,h+.014,p.z-.008),
               (x0+s*.021,h+.019+lift,p.z-.009),
               (x0+s*.033,h+.021+lift,p.z+.009)]
        if i%4==0:
            veil(curve,.0037,direction=X,n=14)
        wisp(curve,c=lerp_col(DARK,BRIGHT,random.random()*.67),r=random.uniform(.00026,.00053),n=13,axis=Z)
    for i in range(22):
        a=s*random.uniform(.46,3.12)
        lift=random.uniform(.007,.018)
        phase=random.random()*tau
        curve=[cap(a+.062*sin(6*t+phase),t,.0032+lift*sinp(t)*(.61+.38*cos(8*t+phase)))
               for t in [0.,.09,.2,.33,.48,.61,.75,.89,.98]]
        tint=lerp_col(MIDDLE,BRIGHT,random.random()*.73)
        radius=random.uniform(.00016,.00038)
        if abs(a)>1.73:
            wisp(curve,c=tint,r=radius,n=35)
    for i in range(10):
        lift=random.uniform(.002,.013)
        pts=[(-.004+s*.001,1.673,-.081),(s*.009,1.683+lift,-.096),
             (s*.029,1.681+lift,-.096-lift),(s*.058,1.663+lift,-.078-lift),
             (s*.076,1.648,-.06-lift),(s*.092,1.635,.006),
             (s*.084,1.649,.043)]
        wisp(pts,r=.00028+.000026*i,c=lerp_col(DARK,BRIGHT,.061*i),n=33)
    # 耳前发脚与颈后蓬松的短绒，顺细发弯曲方向散落。
    for i in range(22):
        a=s*(random.uniform(1.008,1.186) if i<9 else random.uniform(1.79,2.52))
        p=cap(a,.012)
        reach=random.uniform(.021,.045) if i<9 else random.uniform(.043,.093)
        end=V((s*(.06+.0048*sin(i)),p.y-reach,p.z*.81+.008*sin(i*3.1)))
        curve=[cap(a,.24),cap(a,.108,.002),p,
               (p.x-.001*s,p.y-.36*reach,p.z+.009),
               (p.x-.004*s,p.y-.69*reach,p.z+.016),end]
        if i%2==0:
            veil(curve,.008,n=16,direction=V((.43*s,0,.9)))
        wisp(curve,c=lerp_col(DARK,MIDDLE,random.random()),r=random.uniform(.00031,.00081),n=16)


def ponytail():
    def weight(t):
        # 发根至拱顶由同一根骨控制，过了最高点再分段摆动。
        k=row([(0.,0.),(.184,.03),(.325,.97),(.51,1.95),(.76,2.97),(1.,3.)],t)[0]
        j=min(int(k),2)
        return hinge('Tail'+str(j),'Tail'+str(j+1),smooth(k-j))

    center=[(0,1.724,.096),(.001,1.748,.127),(.004,1.765,.163),
            (.009,1.762,.206),(.011,1.727,.243),(.011,1.648,.261),
            (.003,1.573,.258),(-.014,1.509,.249),(-.021,1.445,.265),
            (-.019,1.376,.295),(-.012,1.314,.309),(-.022,1.24,.303),(-.046,1.188,.312)]
    # 先铺连续的椭圆截面，避免仰视时多根独立管束在发顶留下平切端面。
    from face import Profile
    section_size=Profile([(0.,.014,.011),(.074,.032,.024),(.142,.055,.037),
        (.206,.061,.040),(.267,.059,.04),(.354,.056,.042),
        (.49,.05,.037),(.63,.043,.036),(.748,.033,.025),(.87,.021,.016),(1.,.00065,.00056)])
    middle=catmull(center,85)
    def mass(u,v):
        j=round(85*v)
        tangent=(middle[min(85,j+1)]-middle[max(0,j-1)]).normalized()
        normal=tangent.cross(X).normalized()
        across=normal.cross(tangent)
        wide,high=section_size(v)
        angle=tau*u+.34*v-pi*.5
        size=1+.018*sin(12*angle+4*v)+.009*sin(19*angle-6*v)
        p=middle[j]+size*(across*(wide*cos(angle))+normal*(high*sin(angle)))
        c=lerp_col(DARK,MIDDLE,.31+.18*sin(6*angle+.71+v*4)+.111*cos(13*angle))
        return p,c,weight(v),(u*1.87,1.-v*2.3)
    grid(43,85,mass,'Hair')
    frames=[]
    for j,p in enumerate(center):
        tangent=(V(center[min(12,j+1)])-V(center[max(0,j-1)])).normalized()
        normal=tangent.cross(X).normalized()
        frames.append((normal.cross(tangent).normalized(),normal))

    def lock(angle,volume,length,phase):
        path=[]
        for j,p in enumerate(center):
            u=j/12
            lateral,up=frames[j]
            th=angle+.38*sin(8*u+phase)+1.83*u
            size=(.0135+.041*sinp(min(u*2.75,.5))**1.26)*(1-.57*u*u)
            size*=mix(1,volume,smooth(u,0,.38))*mix(.85,1.,smooth(u,.216,.404))
            thick=.68+.18*smooth(u,.33,.52)
            p=V(p)+size*(lateral*cos(th)+up*thick*sin(th))
            p+=u*(.53+.47*smooth(u,.16,.51))*V((.023*sin(12*u+phase),length*u,.023*cos(10*u+phase)))
            path.append(p)
        return path
    for i in range(27):
        a=i*tau/27
        width=random.uniform(.0088,.0184)
        l=random.uniform(-.079,.127)
        phase=random.random()*tau
        path=lock(a,random.uniform(.82,1.07),l,phase)
        hue=lerp_col(DARK,MIDDLE,.05+.66*random.random())
        bundled(path,width,width*.48,hue,weight,n=55,m=8,side=X,loose=True,
                root=.26,taper=random.uniform(.36,.68))
        normal=[(p-V(c)).normalized() for p,c in zip(path,center)]
        tips=[p+n*min(.012,width*.71)*sinp(.919*j/12)**.73*smooth(j,.5,4.8)
              for j,(n,p) in enumerate(zip(normal,path))]
        veil(tips,width*.954,weight,n=44,direction=X if i%3 else Z)
        if i%2==0:
            wisp(tips,weight,r=.00062,c=lerp_col(MIDDLE,BRIGHT,.44*random.random()),n=43,axis=Z)
    # 末端发梢按不同的卷度和长度向外散开，透光区保留绒边。
    for i in range(52):
        a=i*tau/52
        phase=random.random()*tau
        v=random.uniform(1.04,1.45)
        path=lock(a,v,random.uniform(-.103,.118),phase)
        path=[p+V((.011*cos(a*6+u*.73),.018*sin(a+u*.31),.02*sin(a+u*.72)))*sinp(u/14)
              for u,p in enumerate(path)]
        if i%8==0:
            veil(path,.0066,weight,n=50,direction=X)
        elif i%3==0:
            veil(path,.0059,weight,n=53,direction=Z if i%2 else X)
        wisp(path,weight,r=random.uniform(.00026,.00056),c=lerp_col(MIDDLE,BRIGHT,.63*random.random()),n=50)


def silk_threads():
    """顺着梳发方向铺设耳侧、发旋与马尾边缘的散发，根部服帖，发梢轻盈。"""
    rng=random.Random(4712)
    seed=random.getstate()
    # 保证加减绒发不改变衣物和金饰的随机序列。
    def lock(points,count,spread,shadow,w=b,wing=None,strips=0,n=37):
        if wing is None:
            wing=Y
        for i in range(count):
            phase=rng.random()*tau
            dim=lerp_col('171016','654c42',rng.uniform(.08,.91))
            amplitude=spread*rng.uniform(.39,1.27)
            line=[]
            for j,q in enumerate(points):
                t=j/(len(points)-1)
                swing=V((cos(5.63*t+phase),sin(7.1*t+phase),sin(4.85*t+1.38*phase)))
                p=V(q)+amplitude*(.24+.93*sinp(t*.93))*swing
                line.append(p)
            if i<strips:
                veil(line,shadow,w,n=n,direction=wing)
            else:
                wisp(line,w,r=rng.uniform(.000094,.00042),c=dim,n=n,axis=None)

    for side,s in sign_pairs():
        def weight(t):
            return hinge(b,'Temple'+side,smooth(t,.46,.84))
        # 扫过发根的卧绺、轻盖住耳轮上方的发丝和下颌侧一束较长的飘发。
        sweep=[(.007*s,1.678,-.081),(.027*s,1.687,-.098),(.045*s,1.672,-.094),
               (.066*s,1.649,-.081),(.079*s,1.628,-.059),(.088*s,1.613,-.036),
               (.092*s,1.607,-.012),(.092*s,1.605,.015),(.082*s,1.611,.039),
               (.075*s,1.628,.058),(.067*s,1.654,.073),(.044*s,1.689,.09),(.024*s,1.705,.091)]
        lock(sweep,9,.0043,.0067,b,Y,3,48)
        crossing=[(.044*s,1.67,-.087),(.067*s,1.645,-.077),(.08*s,1.617,-.058),
                  (.086*s,1.597,-.042),(.091*s,1.581,-.022),(.096*s,1.569,.007),
                  (.096*s,1.56,.03),(.091*s,1.545,.049),(.085*s,1.524,.055)]
        crossing=[V(p)+Y*(-.0061*sinp(j/8)+.0051*sin(j*.9)) for j,p in enumerate(crossing)]
        lock(crossing,4,.0036,.00294,weight,Y,1)
        wisps=[(.014*s,1.681,-.093),(.033*s,1.665,-.102),
               (.043*s,1.639,-.093),(.058*s,1.614,-.082),(.071*s,1.585,-.062),
               (.079*s,1.566,-.048),(.084*s,1.544,-.038),(.086*s,1.52,-.026),
               (.083*s,1.495,-.028),(.078*s,1.481,-.034)]
        if s<0:
            wisps=[(.015*s,1.683,-.095),(.041*s,1.677,-.103),
                   (.062*s,1.66,-.102),(.074*s,1.637,-.096),(.076*s,1.608,-.09),
                   (.073*s,1.58,-.086),(.062*s,1.559,-.083),(.053*s,1.54,-.085),
                   (.045*s,1.517,-.087),(.046*s,1.491,-.081),(.053*s,1.477,-.076)]
        lock(wisps,6,.0029,.00226 if s>0 else .0038,weight,V((s*.65,0,.76)),1 if s>0 else 3,46)
        # 长鬓发在耳垂下方有第二道弧度。亮边和暗面同向，末梢向外分离。
        if s<0:
            down=[(-.009,1.677,-.084),(-.028,1.683,-.10),(-.045,1.669,-.102),
                  (-.058,1.646,-.095),(-.067,1.618,-.087),(-.07,1.597,-.082),
                  (-.062,1.569,-.084),(-.054,1.548,-.087),(-.045,1.531,-.091),
                  (-.041,1.508,-.09),(-.047,1.488,-.08),(-.059,1.471,-.064)]
            # 近景保留弧线轮廓，末梢用渐细的透光细发卷到耳下。
            wisp(down,weight,.00178,'352029',n=52,axis=Z)
            wisp([V(p)+X*.00039 for p in down],weight,.00108,'3f2a2c',n=49,axis=Z)
            lock(down,9,.0054,.0056,weight,X,4,57)
            wild=[(-.03,1.681,-.092),(-.051,1.676,-.1),(-.075,1.646,-.103),
                  (-.081,1.623,-.097),(-.083,1.598,-.088),(-.079,1.577,-.078),
                  (-.071,1.565,-.078),(-.057,1.554,-.084),(-.049,1.533,-.085)]
            lock(wild,5,.0033,.0037,weight,X,2,47)
            end=[(-.065,1.652,-.087),(-.078,1.623,-.092),(-.082,1.60,-.096),
                 (-.083,1.573,-.091),(-.072,1.552,-.081),(-.058,1.534,-.074),
                 (-.046,1.518,-.082),(-.037,1.486,-.087),(-.041,1.461,-.079)]
            lock(end,4,.0056,.0029,weight,X,1,42)
        else:
            down=[(.009,1.679,-.09),(.027,1.676,-.10),(.043,1.651,-.098),
                  (.054,1.617,-.083),(.067,1.599,-.07),(.074,1.583,-.059),
                  (.087,1.569,-.037),(.095,1.551,-.012),(.099,1.534,.011),
                  (.103,1.523,.04),(.122,1.508,.065),(.13,1.491,.084)]
            lock(down,4,.0027,.00196,weight,Y,1,54)
            stray=[(.028,1.675,-.097),(.041,1.647,-.097),(.048,1.614,-.079),
                   (.061,1.592,-.069),(.075,1.579,-.054),(.086,1.552,-.028),
                   (.111,1.538,-.016),(.133,1.514,.006)]
            lock(stray,1,.0036,.0023,weight,X,0,42)
        # 从顶部分缝越过额角，向两耳方向散开，给逆光一条不规则的轮廓。
        fly=[(.007*s,1.688,-.082),(.022*s,1.708,-.094),(.043*s,1.716,-.078),
             (.057*s,1.711,-.046),(.07*s,1.701,-.018),(.078*s,1.69,.004),
             (.079*s,1.687,.036),(.061*s,1.701,.061),(.033*s,1.718,.08)]
        lock(fly,7,.0063,.0046,b,Y,1,38)
        towards=[(.056*s,1.66,-.081),(.077*s,1.629,-.072),(.089*s,1.612,-.042),
                 (.097*s,1.611,-.012),(.105*s,1.608,.012),(.12*s,1.593,.037),
                 (.128*s,1.571,.059),(.128*s,1.546,.073),(.119*s,1.53,.067)]
        towards=[V(p)+V((.006*s*j/8,-.014*(j/8)**1.4,-.007*sinp(j/8))) for j,p in enumerate(towards)]
        lock(towards,1,.004,.0026,b,Y,0,43)
        over=[(.013*s,1.734,.104),(.029*s,1.767,.116),(.04*s,1.79,.147),
              (.049*s,1.794,.184),(.058*s,1.774,.227),(.066*s,1.735,.263),
              (.065*s,1.68,.288),(.064*s,1.61,.291),(.067*s,1.531,.264),
              (.076*s,1.459,.273),(.07*s,1.413,.301),(.061*s,1.376,.354)]
        lock(over,14,.0116,.0091,lambda t:bind('Tail',.64*t),X,3,53)
        long=[(.026*s,1.728,.116),(.053*s,1.754,.149),(.07*s,1.751,.186),
              (.083*s,1.724,.226),(.091*s,1.689,.242),(.087*s,1.644,.258),
              (.076*s,1.598,.252),(.065*s,1.561,.232),(.061*s,1.521,.214),
              (.071*s,1.462,.234),(.073*s,1.401,.295),(.059*s,1.357,.32)]
        lock(long,9,.014,.0066,lambda t:bind('Tail',.68*t),Z,2,49)
    random.setstate(seed)


def parted_hair():
    """两侧从分缝翻起，斜掠过耳上和红绸。弧线比内层更舒展，避免齐整的硬切边。"""
    seed=random.getstate()
    random.seed(783)
    for side,s in sign_pairs():
        # 把两侧头发贴在发际线上方，中分线露出少量暖色头皮。
        for i in range(6):
            k=i/5
            p=[(-.002+s*.0015,1.666+.011*k,-.082),
               (-.003+s*.0052,1.675+.009*k,-.091),
               (-.003+s*.017,1.684+.011*k,-.098),
               (s*.031,1.68+.016*k,-.101+.003*k),
               (s*.046,1.667+.018*k,-.095+.006*k),
               (s*.063,1.641+.022*k,-.079+.007*k),
               (s*.079,1.621+.027*k,-.05+.009*k),
               (s*.086,1.612+.033*k,-.022),
               (s*.089,1.617+.035*k,.009),
               (s*.08,1.632+.032*k,.038),
               (s*.074,1.654+.026*k,.06),(.044*s,1.69,.088),tip]
            arc=[V(q)+V((s*.0017*cos(i*.93+j),.00115*sin(i*2.5+j),.0017*cos(i*.67+j*.92))) for j,q in enumerate(p)]
            if i in (1,4):
                bundled(arc,.0056,.00203,'1c151c',n=51,m=8,root=.08)
            veil(arc,.0052,n=46,direction=V((.58*s,.77,.12)))
            wisp(arc,c=lerp_col(DARK,MIDDLE,.36+.11*i),r=.00018,n=49)
        # 发簪下方一绺松弛的发团呈 S 形走势。下部斜切颞区，避免沿水平方向像梳齿排列。
        for i in range(5):
            v=i/4.
            sweep=[(s*.012,1.688,-.082),(.033*s,1.692,-.092),
                   (.06*s,1.676+.008*v,-.08),(.079*s,1.65+.012*v,-.064),
                   (.089*s,1.633+.017*v,-.037),(.094*s,1.626+.019*v,-.006),
                   (.091*s,1.63+.019*v,.026),(.08*s,1.643+.019*v,.052),
                   (.071*s,1.67+.018*v,.076),(.054*s,1.698+.009*v,.094),tip]
            arc=[V(q)+V((s*.002*cos(i+j*.52),.0022*cos(i*3.7+j*.43),.0015*sin(i+j))) for j,q in enumerate(sweep)]
            if i in (1,4):
                bundled(arc,.0066,.00257,'231b20',n=47,m=8,root=.08)
            veil(arc,.0083,n=42,direction=Y)
            wisp(arc,c=MIDDLE,r=.00026,n=47)
        for i in range(6):
            curve=[(.038*s,1.693,-.078),(.063*s,1.664,-.084),
                   (.081*s,1.639,-.059),(.091*s,1.623,-.028),
                   (.096*s,1.606,.0),(.104*s,1.594,.019),
                   (.114*s,1.577,.037),(.117*s,1.557,.055),(.111*s,1.537,.051)]
            arc=[V(q)+V((s*.0031*cos(j*.611+i),.00347*sin(i+j*.65),.0038*cos(i*.7+j))) for j,q in enumerate(curve)]
            if i==2:
                veil(arc,.00198,n=40,direction=Y)
            if i in (0,2,3):
                wisp(arc,c=lerp_col(MIDDLE,BRIGHT,.3),r=.00012,n=45)
    random.setstate(seed)


def cheek_locks():
    """偏分不对称。左额一绺分成内外两弧，右鬓在耳前收细，散发顺风绕过下颌。"""
    seed=random.getstate()
    random.seed(8831)

    def near(t):
        return hinge(b,'TempleR',smooth(t,.48,.91))

    def far(t):
        return hinge(b,'TempleL',smooth(t,.53,.9))

    inner=[(-.004,1.672,-.082),(-.014,1.681,-.091),(-.031,1.671,-.091),
           (-.038,1.656,-.083),(-.046,1.641,-.074),(-.054,1.625,-.063),
           (-.065,1.613,-.055),(-.072,1.604,-.039),(-.084,1.594,-.013)]
    for j in range(5):
        t=j/4
        curve=[V(p)+V((-.005*t+.0013*sin(j+i),.0019*cos(i*.82+j)+.013*t*sinp(i/8),
                       -.002-.006*t+.002*sin(j+i*.71))) for i,p in enumerate(inner)]
        if j in (1,2,4):
            bundled(curve[:7],.00366,.0021,'291d22',lambda t: far(.75*t),n=34,m=7,
                    loose=True,taper=.23)
            wisp(curve,far,.0011,'362426',n=44,axis=Z)
        veil(curve,.00764,far,n=35,direction=X)
        wisp(curve,far,.00019,'443038',n=39)
    # 耳前下垂的弧线贴着颞骨，散开到眼尾时改成透光发丝。
    tress=[(-.008,1.674,-.086),(-.019,1.68,-.096),(-.037,1.664,-.09),
           (-.047,1.64,-.079),(-.053,1.622,-.071),(-.062,1.603,-.066),
           (-.067,1.589,-.065),(-.061,1.575,-.071),(-.044,1.557,-.085),
           (-.048,1.534,-.09),(-.055,1.509,-.082)]
    for j in range(6):
        line=[V(p)+V((-.00175*j+.0014*cos(j*.87+i),.0033*sin(j*.73+i*.92),
                      -.0019*j+.0023*cos(i*.88+j))) for i,p in enumerate(tress)]
        if j in (0,3,4):
            bundled(line[:6],.0047,.00201,'2d1c1d',lambda t: far(.55*t),n=26,m=6,
                    loose=True,taper=.28)
        veil(line,.0071-.00036*j,far,n=38,direction=X)
        wisp(line,far,.00152-.00017*j,'2c1b1e',n=44,axis=Z)
    long=[(-.009,1.682,-.097),(-.031,1.687,-.106),(-.048,1.661,-.093),
          (-.062,1.637,-.091),(-.069,1.611,-.086),(-.065,1.589,-.084),
          (-.052,1.562,-.087),(-.041,1.544,-.092),(-.043,1.518,-.092),
          (-.051,1.491,-.078),(-.06,1.471,-.058)]
    for j in range(4):
        curve=[V(p)+V((.0018*sin(i*.56+j),.0027*cos(j*1.83+i),.0033*sin(i*.48+j)))
               for i,p in enumerate(long)]
        if j==1:
            wisp(curve,far,.00184,'35252a',n=53,axis=Z)
            wisp([V(q)+X*.00049 for q in curve],far,.00124,'402a28',n=54,axis=Z)
        if j in (0,1,2):
            veil(curve,.0049,far,n=45,direction=X)
        wisp(curve,far,.000183,'57423e',n=50)
    sideburn=[(.038,1.661,-.084),(.06,1.639,-.07),(.074,1.618,-.048),(.078,1.597,-.028),
              (.073,1.579,-.026),(.071,1.561,-.029),(.071,1.538,-.028),
              (.074,1.519,-.023),(.065,1.493,-.029),(.059,1.481,-.036)]
    for j in range(6):
        line=[V(q)+V((.002*sin(i+j*1.1),.0033*cos(i*.76+j),.0028*sin(i*.66+j*1.7)))
              for i,q in enumerate(sideburn)]
        if j<4:
            veil(line,.0047,near,n=39,direction=Z)
        wisp(line,near,.00016,'2f1f24',n=44)
    outward=[(.041,1.66,-.081),(.065,1.62,-.07),(.081,1.591,-.048),(.089,1.578,-.026),
             (.104,1.563,-.004),(.128,1.548,.017),(.143,1.533,.027),(.148,1.515,.038),
             (.141,1.499,.042),(.118,1.479,.044),(.114,1.458,.039)]
    for j in range(3):
        line=[V(q)+V((.003*sin(i+j*1.6),.004*cos(i*.66-j),.006*sin(i*.53+j)))
              for i,q in enumerate(outward)]
        if j==1:
            veil(line,.00283,near,n=45,direction=Y)
        wisp(line,near,.00019,'493328',n=51)
    # 耳后一缕轻发在发结外侧逆光时勾出头部轮廓。
    wind=[(.021,1.685,-.094),(.044,1.661,-.093),(.062,1.637,-.084),
          (.079,1.62,-.062),(.092,1.611,-.037),(.103,1.605,-.007),
          (.119,1.593,.02),(.135,1.573,.034),(.139,1.552,.047),
          (.127,1.527,.055),(.119,1.51,.047),(.12,1.495,.029)]
    for j in range(3):
        line=[V(q)+V((.0045*cos(i*1.1+j*.94),.0021*sin(i*.92+j),.004*sin(.77*i+j)))
              for i,q in enumerate(wind)]
        wisp(line,near,.000263-.000058*j,'594137',n=53,axis=Z)
        if j==1:
            veil(line,.00233,near,n=47,direction=Y)
    # 额前几根纤细绒发越过主束，留出不连续的透光轮廓。
    for s in (-1,1):
        fly=[(.011*s,1.681,-.094),(.023*s,1.696,-.106),
             (.047*s,1.687,-.112),(.071*s,1.662,-.098),
             (.086*s,1.635,-.088),(.092*s,1.606,-.081),(.085*s,1.581,-.071)]
        for j in range(2):
            line=[V(p)+V((s*.004*cos(i+j*.65),.003*cos(j+i*.57),.0051*sin(i+j)))
                  for i,p in enumerate(fly)]
            wisp(line,b,.00013+.000016*j,'51413d',n=43,axis=Z)
    random.setstate(seed)


def hair():
    scalp()
    ponytail()
    silk_threads()
    parted_hair()
    cheek_locks()
    # 过拱顶的细丝比内部的发团更蓬松，在天光下保留稀疏外轮廓。
    for s in (-1,1):
        for j in range(6):
            spread=.005+j*.0024
            axis=[(.023*s,1.731,.111),(.039*s,1.777,.146),(.045*s,1.786,.194),
                  (.051*s,1.762,.237),(.056*s,1.713,.278),(.051*s,1.653,.308),
                  (.046*s,1.598,.316),(.068*s,1.53,.291),(.065*s,1.456,.286)]
            line=[V(p)+V((s*spread*sin(1.22*j+i*.69),
                (.01*sin(i*.96+j*1.71)+.014)*smooth(i,6,3),.018*cos(2.42*j+.77*i)))*sinp(i/9)
                for i,p in enumerate(axis)]
            wisp(line,lambda t:bind("Tail",.37*t),r=.00044-.000045*j,
                 c=lerp_col(MIDDLE,BRIGHT,.76-.079*j),n=47,axis=Z)
    # 红绳在束发的斜面上连续绕过三次。细金线嵌在包边，末梢有一束短结。
    root=V((0,1.724,.096))
    forward=V((0,.457,.89)).normalized()
    vertical=forward.cross(X)
    # 贴着发髻收拢下摆，不露出平切的圆筒底部。酒红内褶托住最上层三匝红绸。
    def knot(u,v):
        a=tau*u
        sweep=.025*sin(2*a-.6)
        panel=(.0182+.023*sinp(.060+.904*v)**.605+.00078*sin(5*a+.2))
        depth=.067*v-.027+.0038*cos(a)
        p=root+forward*depth+(X*cos(a+sweep)+vertical*.787*sin(a+sweep))*panel
        return p,lerp_col('5d1222','b32424',.23+.11*cos(5*a)+.19*sinp(v)),b
    grid(32,14,knot,'Silk',True,cap=True)
    def wrap(u,v):
        a=tau*(v*3.57+.19)+.21*u
        dist=(.021*u+.039*v-.0215)+.0057*sin(a+.8*v)+.0036*sin(a*2+v*2.03)
        ra=.0413+.0034*sinp(u)+.0016*sin(a*3+u)+.0019*v+.00073*sin(11*u+4*v)
        p=root+dist*forward+ra*(cos(a)*X+sin(a)*vertical*.786)
        c=lerp_col('711524','da2f37',.34+.26*sinp(u)+.16*cos(6*v+u))
        return p,c,b
    grid(6,95,wrap,'Silk')
    for u in [.04,.94]:
        tube([wrap(u,k/95)[0] for k in range(96)],.00041,'ea7b4b',b,'Silk',4,cap=False)
    for s in [-1,1]:
        orb(root+V((.035*s,.004,.004)),(.013,.016,.011),'a51b26',b,'Silk',10,7)
    # 两条燕尾长绸的宽度、捻角和长度保持差异，细褶从绳结过渡到迎风段。
    for prefix, s in [('RibbonA',-1),('RibbonB',1)]:
        pts=[bones[prefix+str(k)][1] for k in range(4)]
        pts[0]=root+V((s*.033,.003,.0))
        pts.insert(1,root+V((s*.061,-.018,.038)))
        pts.append(V((s*.18,1.125 if s==-1 else 1.213,.29)))
        pts.append(V((s*.228,1.018 if s==-1 else 1.111,.332)))
        path=catmull(pts,45)
        # 骨链控制大动作，偏离控制线的扭面形成绸边的小折线与正反面。
        for j,p in enumerate(path):
            v=j/45
            p.x+=s*(.013*sin(12*v+.74*s)+.0072*cos(18*v+s))*sinp(.91*v)
            p.z+=(.036*sin(10*v-1.71*s)+.024*sin(17*v+s))*sinp(.937*v)**1.14
            p.y+=.008*sin(13*v+s)*v
        def silk(u,v):
            i=round(v*45)
            a=.52+7.68*v+.87*s+.72*sin(14*v+1.48*s)
            width=(.0209+.0035*sin(v*10))*(2*u-1)*(.41+.59*smooth(v,0,.26))
            fold=.0023*sin(tau*u+v*8)+.0045*abs(2*u-1)**3+.0049*cos(4*v+2*u)+.00083*cos(16*u+v*5)
            p=path[i]+V((width*cos(a)-fold*sin(a),.005*sin(v*9),width*sin(a)+fold*cos(a)))
            p.y+=.041*(1-abs(u*2-1))*v**15
            return p,lerp_col('8a1423','df302e',.396+.21*sin(v*12+u)+.159*cos(u*8+v*4)+.094*cos(19*u+v*7)),bind(prefix,v)
        grid(6,45,silk,'Silk')
        for u in [0,1]:
            tube([silk(u,k/45)[0] for k in range(46)],.00054,'d75939',lambda t:bind(prefix,t),'Silk',4)
        ornament([silk(k/6,.994)[0] for k in range(7)],bind(prefix,1),.00064,'fa8242')
    # 支线奖励小钟，独立材质可由游戏状态开关。
    arc=[(.038,1.727,.102),(.056,1.722,.105),(.068,1.711,.102),(.072,1.703,.104)]
    tube(arc,.0031,RED,b,'Bell',9,10)
    loop_trim(lambda t:V((.071,1.705+.006*sin(t*tau),.104+.006*cos(t*tau))),b,.00166,BRASS,14,'Bell')
    loop_trim(lambda t:V((.073+.005*cos(t*tau),1.702+.006*sin(t*tau),.104)),'Chime',.00137,GILT,13,'Bell')
    # 发铃内壁留空，让低机位能看到悬挂的铜舌。两道回纹带夹住旧铜的暗面。
    def point(a,y,r):
        return V((.073+r*sin(a),y,.104+r*cos(a)))
    section_profile=[
        (.0021,1.695,'492c1d'),(.0093,1.691,'302326'),(.0129,1.6763,'412d26'),
        (.0146,1.676,'87613e'),(.0153,1.6766,'c4935f'),(.0151,1.6777,'c19155'),
        (.0133,1.6788,'453536'),(.0122,1.681,'735539'),(.0114,1.685,'957450'),
        (.0106,1.69,'795943'),(.0101,1.6935,'846042'),(.0098,1.696,'61453a'),
        (.0083,1.698,'71594c'),(.006,1.6998,'92724c'),(.003,1.7006,'79513a')]
    def forged(u,v):
        r,h,dye=section_profile[round(v*(len(section_profile)-1))]
        a=u*tau
        scale=.871+.13*cos(15.*a+v*7.)+.069*cos(32.*a+v*4.)+.1*cos(2.*a)
        return point(a,h,r),tint(dye,scale),'Chime'
    grid(44,len(section_profile)-1,forged,'Bell',True,cap=True)
    for h,r,width in [(1.677,.0151,.00048),(1.681,.01224,.00041),
                      (1.689,.01089,.00036),(1.694,.01018,.00051)]:
        loop_trim(lambda t:point(t*tau,h,r),'Chime',width,'dab577',32,'Bell')
    for j in range(10):
        a0=tau*j/10
        orb(point(a0,1.69144,.01039),(.00095,.00095,.00095),'c99f63','Chime','Bell',6,4)
        curl=[(0.,0.),(.097,.00175),(.317,.00215),(.418,.001),(.383,-.00076),
              (.244,-.0011),(.193,-.00037),(.229,.00043),(.292,.00036)]
        ornament([point(a0+a,1.68454+h,.01161-.17*h) for a,h in curl],'Chime',.00031,
                 'c1955a',n=12,mat='Bell')
    tube([(.073,1.692,.104),(.073,1.672,.104)],.00086,'ad7946','Chime','Bell',7)
    orb((.073,1.673,.104),(.0028,.0036,.0028),'b7874e','Chime','Bell',11,8)

