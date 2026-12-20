"""短袍、襟线、束甲及开衩绣摆。"""
from sculpt import *


def torso():
    shape = [(.923,.169,.110,-.002),(.96,.16,.103,0),(1.008,.146,.095,-.002),
        (1.041,.135,.09,-.002),(1.104,.119,.085,.0),(1.15,.122,.085,.001),
        (1.192,.13,.098,.001),(1.219,.139,.102,-.002),(1.265,.148,.115,-.009),
        (1.298,.154,.122,-.013),(1.334,.158,.113,-.007),(1.365,.170,.095,-.003),
        (1.396,.176,.080,.001),(1.411,.169,.071,0),(1.427,.125,.067,.001),
        (1.439,.079,.058,.0)]
    def surface(a,h,off=0):
        rx,rz,z = row(shape,h)
        fold = (.003*sin(6*a+40*h)+.0029*cos(4*a-28*h))*smooth(h,1.405,1.275)
        fold += .0026*sin(2*a+143*h+.87*sin(4*a))*exp(-((h-1.156)/.064)**2)
        off+=fold
        relief=smooth(cos(a),.2,.84)
        bust=exp(-((abs(a)-.51)/.4)**2-((h-1.289)/.044)**2)
        return V(((rx+off)*sin(a),h,z-(rz+off)*cos(a)-.012*bust*relief))
    def shirt(u,v):
        a = pi-u*tau
        h = mix(.928,1.439,v)
        c = lerp_col(NAVY,INDIGO,.5-.36*sin(h*41+4*a))
        c *= .95+.12*cos(16*a+12*h)+.1*sin(h*68)
        return surface(a,h),c,torso_weight(h)
    grid(48,39,shirt,'Silk',True,cap=True)
    def diagonal(back,base,extent,width,mat,c,off,curve=0):
        def band(u,v):
            h=mix(1.045,1.434,v)
            a=base+extent*v+(u-.5)*width+sinp(v)*curve
            # 背后的肩带在肩缝收进外袍，避免正面转头时显出悬浮的金线端点。
            inset=.013*smooth(v,.905,1) if back else 0.
            p=surface(a,h,off-inset)
            return p,tint(c,.83+.24*sinp(u)),torso_weight(h)
        grid(4,36,band,mat,flip=True)
        for q in [0,1]:
            tube([band(q,j/36)[0] for j in range(37)],.00135,BRASS,lambda t:torso_weight(mix(1.045,1.434,t)),'Bronze',4)
        if mat=='Hide':
            for h in [.34,.71]:
                arc=[(.024,h-.035),(.024,h+.043),(.984,h+.043),(.984,h-.035),(.024,h-.035)]
                ornament([band(u,v)[0] for u,v in arc],torso_weight(mix(1.045,1.434,h)),.0024,GILT)
                orb(band(.46,h)[0],(.0029,.0032,.0029),GILT,torso_weight(mix(1.045,1.434,h)),'Bronze',7,4)
    diagonal(0,.84,-.979,.229,'Silk',SILK,.0044,-.084)
    diagonal(0,.98,-.966,.107,'Silk',INDIGO,.0069,-.087)
    diagonal(0,.68,-1.58,.178,'Hide',BROWN,.011,-.14)
    diagonal(1,-pi-1.00,2.0,.17,'Hide',BROWN,.008)
    diagonal(1,pi+1.0,-2.0,.16,'Hide',LEATHER,.005)
    # 绣叶跟随合身袍片，印花与网格共用躯干骨。
    def shoulder_art(front,side):
        a0=.592 if front else pi-.66
        def plane(x,y):
            return surface(side*(a0+x/.162),y,.0033)
        def thread(points,width=.0013,color='d6a25a',steps=15):
            stroke=catmull([(x,h,0) for x,h in points],steps)
            tube([plane(p.x,p.y) for p in stroke],lambda u:width*(1-.72*u),color,
                 lambda t:torso_weight(stroke[round(t*steps)].y),'Bronze',4,cap=False)
        def embroider(x,h,size,a,c=GILT,vein=False):
            ginkgo(plane,x,h,size,a,lambda _,y:torso_weight(y),c,vein,stem=not front)
        if front:
            # 右襟自腋下向锁骨分成三枝，扇叶在枝条两侧留空，避免金线堆成一束。
            trunk=[(.079,1.211),(.055,1.237),(.037,1.26),(.027,1.282),(.026,1.309),
                   (.031,1.331),(.024,1.357),(.013,1.379),(.012,1.402),(.017,1.415)]
            thread(trunk,.00162,'cca15a',42)
            def branch(path,size,angle,color):
                thread(path,.00108,'d6a15e',12)
                embroider(*path[-1],size,angle,color,True)
            fork=[trunk[2],(.018,1.273),(-.005,1.281),(-.021,1.295)]
            branch(fork,.022,.35,'d9ad63')
            branch([fork[1],(.006,1.267),(-.01,1.26)],.018,1.51,'c8964b')
            branch([fork[2],(-.025,1.283),(-.038,1.288)],.012,.76,'dbad76')
            branch([trunk[3],(.02,1.304),(.006,1.32)],.018,.4,'d9ad69')
            branch([trunk[4],(.039,1.319),(.047,1.331)],.016,-.52,'d3a560')
            branch([trunk[5],(.016,1.34),(.006,1.357)],.014,.58,'c59255')
            branch([trunk[6],(.014,1.366),(-.002,1.376)],.021,.75,'d9ad6f')
            branch([trunk[7],(.016,1.39),(.021,1.396)],.016,-.48,'d29750')
            branch([trunk[8],(.011,1.412),(.004,1.419)],.013,.59,'cba162')
        else:
            thread([(-.046,1.251),(-.03,1.308),(-.018,1.33),(.014,1.362),
                    (.005,1.382),(.02,1.405)],.00134,GILT,25)
            thread([(-.014,1.335),(-.008,1.351),(-.016,1.367)],.00128)
            embroider(-.014,1.365,.016,.54)
            embroider(.014,1.358,.017,-.83)
            embroider(.009,1.383,.019,.49)
        # 如意云头顺着腰线攀升。次轮廓比主线更浅，近景才读得出双层金丝。
        for i in range(3):
            base=(.052-.033*i) if front else (-.031+.036*i)
            h=1.176+.028*i
            def curl(dx,dy):
                return (base+dx if front else base-dx,h+dy)
            thread([curl(.018,-.013),curl(.007,-.011),curl(.003,-.004),curl(.009,.002),
                    curl(.018,.002),curl(.008,.011),curl(-.006,.012),curl(-.011,.007),
                    curl(-.006,.001),curl(.001,.006)],.00126,'997b58',24)
            thread([curl(.039,-.025),curl(.006,-.015),curl(-.013,-.006),
                    curl(-.022,.009),curl(-.014,.018),curl(.001,.017)],.00103,'a58156',18)
            thread([curl(.03,-.019),curl(.028,-.005),curl(.02,.003),curl(.023,.012)],.0008,'bc9768',13)
    shoulder_art(True,1)
    shoulder_art(False,-1)
    shoulder_art(False,1)
    # 颈部立领，正中留三角缺口，外沿金线与牙白内衬分层。
    for s in [-1,1]:
        def collar(u,v):
            a=mix(.091+.108*v,pi,u)*s
            # 侧颈留出转头空间，让后领的弧线从下颌下方连续抬向枕骨。
            roll=smooth(v,.34,1.)*.014*smooth(cos(a),.94,-.62)
            y=1.421+.061*v-.007*cos(a)-.0028*smooth(v,.27,1.)+roll
            r=.002*sin(11*v+3*a)*sinp(v)
            top=V((sin(a)*(.083-.036*v+.010*v**3+r),y,-cos(a)*(.075-.030*v+.011*v**3+r)))
            pinch=smooth(v,.27,1.)
            top.x-=.0044*pinch*sin(a)
            top.z+=pinch*(.0068*smooth(cos(a),-.26,1.)+.0035*smooth(cos(a),-.4,-.94))
            foot=surface(a,y,-.0026)
            p=foot.lerp(top,smooth(v,0,.41))
            c=lerp_col(INK,INDIGO,.34+.27*v+.082*sin(16*v))
            # 领座缝在肩上。后领贴近枕骨，随颈部转动，前领的金边保留挺度。
            move=smooth(v,.11,.94)
            head=.16+.46*(.5-.5*cos(a))**3
            w=weights('Chest',1-move,'Neck',move*(1-head),'Head',move*head)
            return p,c,w
        grid(22,8,collar,'Silk',flip=s>0)
        for t,c,r in [(1,SILK,.0039),(.9,GILT,.0013)]:
            ornament([collar(k/22,t)[0] for k in range(23)],lambda u:collar(u,t)[2],r,c)
        for u,r,c in [(0,.0025,GILT),(.012,.0016,SILK)]:
            ornament([collar(u,k/8)[0] for k in range(9)],lambda v:collar(u,v)[2],r,c)
    # 领座不再让直角布片穿过襟线。两侧衣扣各有一根穿环的双股织绳。
    for h in [1.382,1.408]:
        center=surface(.01,h,.014)
        for s in [-1,1]:
            loop_trim(lambda t:center+V((s*(.012+.011*cos(t*tau)),.0035*sin(t*tau),-.0013*sin(t*tau))),
                      'Chest',.0012,BRASS,17,'Bronze')
            tail=center+X*(s*.021)
            orb(tail,(.0036,.0038,.0022),GILT,'Chest','Bronze',7,4)
            orb(tail-Z*.0018,(.00198,.00198,.0011),BRONZE,'Chest','Bronze',7,4)
        orb(center,(.0055,.0049,.0047),GILT,'Chest','Bronze',8,5)
        orb(center-Z*.003,(.0036,.0036,.0029),BRONZE,'Chest','Bronze',7,4)
    def strap(level,width,offset,slope,c,mat='Hide'):
        def path(u,v):
            a=-u*tau
            y=level+width*(v-.5)+slope*sin(a)
            return surface(a,y,offset),lerp_col(c,BRONZE,.12*cos(tau*v)+.15),torso_weight(y)
        grid(28,4,path,mat,True)
        for edge in [0,1]:
            pts=[path(k/28,edge)[0] for k in range(29)]
            tube(pts,.0018,BRASS,lambda t:torso_weight(pts[round(28*t)].y),'Bronze',5)
    strap(1.063,.105,.013,.0,LEATHER)
    strap(1.105,.046,.019,-.029,BROWN)
    strap(1.041,.041,.022,.037,BROWN)
    strap(1.017,.034,.026,-.035,LEATHER)
    # 束腰带两片锻铜镶口、折角描金与中央扣花。
    for az,h0 in [(0,1.098),(pi,1.061)]:
        def buckle(u,v):
            a=az+.79*(u-.5)
            h=h0+(.027+.028*sinp(u)**1.2)*(v-.5)-.011*(u-.5)
            return surface(a,h,.026+.004*sinp(v)*sinp(u)),lerp_col('463032','956a44',.57*sinp(u)+.16*v),torso_weight(h)
        grid(16,6,buckle,'Bronze',flip=True)
        for edge in [0,1]:
            ornament([buckle(k/16,edge)[0] for k in range(17)],torso_weight(h0),.00202,BRASS)
            ornament([buckle(edge,k/6)[0] for k in range(7)],torso_weight(h0),.00192,GILT)
        for s in [-1,1]:
            path=[(.0,.24),(.13,.48),(.25,.67),(.359,.55),(.369,.36),(.282,.38),(.31,.49)]
            ornament([buckle(.5+s*x,y)[0]-Z*.002*cos(az) for x,y in path],torso_weight(h0),.0014,GILT,n=12)
    for offset,h,sz in [(0,1.097,.020),(.4,1.037,.027),(-.48,1.013,.022),(pi,1.05,.027)]:
        p=surface(offset,h,.032)
        l=V((-cos(offset),0,-sin(offset))).normalized()
        flower(p,l,Y,sz,torso_weight(h))
    for s in [-1,1]:
        for j in range(6):
            a=s*(j*.43+.5)
            h=1.105-.029*sin(a)
            p=surface(a,h,.022)
            orb(p,(.0032,.0032,.0032),GLINT,torso_weight(h),'Bronze',7,4)
    # 红绳坠与腰牌随跑动单独摆动。
    p=V((.13,.996,-.115))
    loop_trim(lambda t:p+V((.019*cos(t*tau),.02*sin(t*tau),.003*cos(t*tau))),
              'Knot',.0035,GILT,13)
    for i in range(2):
        d=V((.022*i,.0,.002))
        tube([p+d,p+V((.042,-.049,.008))+d,p+V((.056,-.097,.024))+d],
             .0037,RED,'Knot','Silk',6,n=8)
    q=p+V((.056,-.097,.024))
    orb(q,(.013,.015,.013),BRASS,'Knot','Bronze',9,6)
    tube([q,q+V((.009,-.103,.026))],lambda t:.008+.011*t,'d32b34','Knot','Silk',10)
    for i in range(3):
        tube([q+V((.009*i,-.03,0)),q+V((.01+.012*i,-.113,.022))],
             .0025,ROSE,'Knot','Silk',4)


def skirt():
    # 两侧衣摆分别绑定。正面贴腿以预留跨步空间，后摆随迈步与惯性展开。
    for side,s in sign_pairs():
        def panel(start,end,dy,c1,c2,offset,lean=0,pattern=0):
            def drape(u, v):
                drop = dy + (u-.5)*.148 + sin(u*pi)*.037 + .017*cos(u*5.4+s*.92)
                angle = mix(start+.13*lean*v, end+lean*v, u)
                return angle, drop*v

            def shape(u,v,r=0):
                # u 为横向角度，v=0 在腰、1 在下摆。
                angle, length = drape(u, v)
                a = s*angle
                y = 1.023-length
                # 后襟和里衬裁片长短不同。用同一身高处的折线确定内外两层的褶皱。
                if start >= 1.76:
                    v = length / .66
                z0=.012+.071*v**1.3
                radius=.156+.132*v**.73 + offset
                fold=(.010+.006*v)*cos(a*15+v*1.8)+.007*cos(27*a-6*v)+.0026*sin(11*v+a*23)
                fold+=.018*v**2*sin(6*a-7*v+s)
                zrad=.106+.137*v**.75 + offset
                p=V((sin(a)*(radius+fold+r),y,z0-(zrad+fold+r)*cos(a)))
                return p
            def layer(u,v):
                if start >= 1.76:
                    angle, length = drape(u, v)
                    back = smooth(angle, 2.09, 2.89)
                    w = smooth(length, 0, .184)
                    hem = smooth(length, .185, .536)
                    return weights(
                        'Pelvis', 1-w,
                        'Skirt'+side, w*(1-back)*(1-hem), 'Hem'+side, w*(1-back)*hem,
                        'BackSkirt'+side, w*back*(1-hem), 'BackHem'+side, w*back*hem)
                a=abs(mix(start,end,u))
                w=smooth(v,0,.3)
                hem=smooth(v,.2,.82)
                front=1-smooth(a,.335,1.61)
                return weights('Pelvis',1-w, 'Thigh'+side,w*front*(1-.16*v),
                     'Skirt'+side,w*(1-hem)*(1-front*(1-.16*v)),
                     'Hem'+side,w*hem*(1-front*(1-.16*v)))
            def sheet(u,v):
                a=mix(start,end,u)
                c=lerp_col(c1,c2,.1+.76*v)*(.89+.11*cos(a*15+1.8*v)+.07*sin(27*a-6*v))
                return shape(u,v),c,layer(u,v)
            cols=15 if end-start<1.25 else 23
            grid(cols,18,sheet,'Silk',flip=s<0)
            for i in [0,1]:
                pts=[shape(i,j/18,.0003) for j in range(19)]
                ornament(pts,lambda u:layer(i,u),.0025,GILT if pattern else BRASS)
                grid(18,1,lambda u,v:(shape(i,u,-.0032*v),BRASS,layer(i,u)),'Silk')
            grid(cols,1,lambda u,v:(shape(u,1,-.0032*v),BRASS,layer(u,1)),'Silk')
            for v0,r in [(1,.0024),(.964,.00115)]:
                pts=[shape(i/cols,v0,.001) for i in range(cols+1)]
                ornament(pts,lambda u:layer(u,v0),r,GILT if pattern else BRASS)
            if pattern:
                # 金线枝叶，按每个绣点的衣摆坐标给予同样的蒙皮权重。
                def map_uv(dx,dy):
                    return .5+dx/((end-start)*.244),.82-dy/.55
                def art(dx,dy):
                    u,v=map_uv(dx,dy)
                    return shape(u,v,.0055)
                path=[(-.03,-.044),(.024,.019),(-.021,.066),(.026,.113),(.015,.165),(-.014,.195)]
                if pattern==2:
                    path=[(-x,y) for x,y in path]
                pp=catmull([(x,y,0) for x,y in path],24)
                thread=[art(p.x,p.y) for p in pp]
                def stitch_w(u):
                    p=pp[round(u*24)]
                    return layer(*map_uv(p.x,p.y))
                tube(thread,lambda t:.00186*(1-.68*t),GILT,stitch_w,'Bronze',4)
                for j,(x,y) in enumerate(path[1:-1]):
                    a=1.1*(-1 if x<0 else 1)
                    stitch=lambda dx,dy:layer(*map_uv(dx,dy))
                    ginkgo(art,x,y,.033-j*.003,a,stitch,GILT,False)
                    if j<2:
                        ginkgo(art,x,y+.004,.021,-a*.35,stitch,BRASS,False)
                # 回纹边角
                for anchor in [.12,.84]:
                    uv=[(anchor+.068*cos(i*.43)*(1-i/27),.899+.023*sin(i*.43)*(1-i/27)) for i in range(19)]
                    ornament([shape(u,v,.0045) for u,v in uv],lambda t:layer(*uv[round(t*18)]),.00114,BRASS)
            if pattern!=0 or c2==SILK:
                color='c79356' if pattern else '725c54'
                for j in range(3):
                    u0=.08+j*.302
                    swirl=[(.00,.917),(.07,.877),(.14,.861),(.216,.815),(.277,.835),
                           (.284,.864),(.225,.874),(.19,.853),(.225,.842)]
                    uv=catmull([(u0+x,y,0) for x,y in swirl],20)
                    ornament([shape(p.x,p.y,.004) for p in uv],
                        lambda t:layer(*uv[round(t*20)][:2]),.00136,color)
        panel(.574,2.022,.584,'c8b79e',SILK,-.004,-.113,0)
        panel(.006,.796,.517 if s<0 else .608,NAVY,INDIGO,.013,.021,1)
        panel(1.255,1.802,.338,'1c273e',NAVY,.021,.11,0)
        panel(1.768,pi-.018,.646,NAVY,'30476b',.018,-.122,2)
        # 向后掠起的薄里衬与主袍错开，低姿突刺时能看到前后两道弧线。
        panel(2.27,pi-.029,.683 if s>0 else .635,'a79788',SILK,-.012,.051,0)
        # 腰侧短护裙用三道皮革甲片，间隙露出里衣。
        for k in range(3):
            def guard(u,v):
                a=s*mix(.94,2.26,u)
                h=1.011-.039*k-.048*v-.017*sinp(u)
                r=.182+.016*k+.013*v
                p=V((r*sin(a),h,-(r-.06)*cos(a)))
                return p,lerp_col(LEATHER,BROWN,.26+.48*v),'Pelvis'
            grid(13,3,guard,'Hide',flip=s<0)
            ornament([guard(j/10,1)[0] for j in range(11)],'Pelvis',.0023,BRASS)
            for u in [.1,.9]:
                orb(guard(u,.6)[0],(.004,.004,.004),GILT,'Pelvis','Bronze',6,4)

