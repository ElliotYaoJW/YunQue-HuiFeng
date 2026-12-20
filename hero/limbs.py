"""合臂、护肩、手掌、革靴与佩剑。"""
from sculpt import *


def sword_hand(x, hand):
    """沿同一组指节布线捏出握剑、虚握、松指三种手势，过渡时保留指节体积。"""
    def shape(material, level):
        # 掌根贴近腕部，虎口在食指一侧。握柄时让掌心让出剑柄及绕线的厚度。
        center = mix(.022, .003, level)
        shell([
            (.752, .010, .029, x + center, 0.),
            (.762, .0155, .041, x + center, 0.),
            (.776, .016, .041, x + center, 0.),
            (.786, .016, .040, x + center * .87, -.001),
            (.800, .021, .0375, x + center * .49, -.003),
            (.817, .022, .032, x + center * .14, -.002),
            (.843, .027, .030, x, 0.),
        ], LEATHER, hand, material, m=20)
        for j in range(4):
            z = -.0295 + .0196 * j
            reach = [.068, .073, .066, .052][j]
            angle = .003 * (j - 1)
            spread = z * (1.105 + .016 * j)
            grip = [
                (x + .023, .778, z), (x + .025, .758, z), (x + .012, .746, z),
                (x - .010, .747, z), (x - .022, .760, z), (x - .023, .776, z - .001),
            ]
            half = [
                (x + .012, .776, z), (x + .015, .752, z), (x + .007, .731, z),
                (x - .010, .722 + angle, spread), (x - .029, .728 + angle, spread),
                (x - .038, .741 + angle, spread),
            ]
            opened = [
                (x + .005, .776, z), (x + .007, .754, z),
                (x + .005 - angle, .754 - reach * .30, z * 1.06),
                (x - .001 - angle, .754 - reach * .62, spread),
                (x - .015 - angle, .754 - reach * .806, spread),
                (x - .026 - angle - (.003 if j == 3 else 0.), .754 - reach * .892, spread),
            ]
            path = [grip, half, opened][round(level * 2)]

            def radius(t):
                taper = (1 - .68 * smooth(t, .88, 1))
                return (.0104 - .0028 * t + .0006 * cos(t * 5 * pi)) * taper * (1 - j * .031)

            def dye(t):
                if t < .30:
                    return lerp_col(BROWN, LEATHER, .6 * sinp(t * 3))
                return lerp_col(WARM, FAIR, .56 + .38 * sinp(t))

            tube(path, radius, dye, hand, material, 10, n=16, axis=Z)
            tip = V(path[-1])
            d = (tip - V(path[-2])).normalized()
            normal = d.cross(Z).normalized()
            orb(tip - d * .006 - normal * .00665,
                (.0046, .0054, .0012), 'edb7a8', hand, material, 8, 5, (Z, d, -normal))
        thumb = [
            [(x + .005, .801, -.024), (x - .008, .794, -.039),
             (x - .026, .781, -.043), (x - .031, .767, -.037), (x - .028, .759, -.026)],
            [(x, .803, -.024), (x - .014, .785, -.039),
             (x - .026, .766, -.046), (x - .029, .750, -.041), (x - .026, .741, -.031)],
            [(x - .003, .805, -.025), (x - .011, .785, -.037),
             (x - .022, .766, -.047), (x - .031, .753, -.049), (x - .033, .744, -.044)],
        ][round(level * 2)]
        tube(thumb, lambda t: (.014 - t * .0049) * (1 - .61 * smooth(t, .87, 1)),
             lambda t: FAIR if t > .5 else BROWN, hand, material, 10, 14, axis=Z)

    part = parts['Skin']
    first = len(part.pos)
    shape('Skin', 0)
    part.targets = {}
    for label, level in [('Loose', .5), ('Relaxed', 1.)]:
        shape(label, level)
        alternate = parts.pop(label)
        assert len(alternate.pos) == len(part.pos) - first
        part.targets[label] = part.pos[:first] + alternate.pos


def arms():
    for side,s in sign_pairs():
        x=s*.195
        upper='Upper'+side
        fore='Fore'+side
        hand='Hand'+side
        def arm_weight(a,h,v):
            if h>1.347:
                return hinge(upper,'Shoulder'+side,smooth(h,1.347,1.452)*smooth(-sin(a)*s,-.15,1)*.66)
            return hinge(fore,upper,smooth(h,1.048,1.166))
        def fold(p,a,h,v):
            gain=smooth(h,1.398,1.112)
            frequency=9*a+h*18+cos(h*63)*.68
            q=.0038*sin(frequency)+.0037*cos(5*a-18*h)
            q+=.0056*gain*cos(2*a+86*h)+.0024*sin(17*a+19*h)
            return p+V((q*sin(a),gain*(.005*cos(a+76*h)+.009*sin(2*a-8*h)),-q*cos(a)))
        profile=[(1.045,.043),(1.050,.048),(1.057,.047),(1.064,.050),(1.071,.064),
                 (1.078,.071),(1.086,.0715),(1.095,.063),(1.102,.062),(1.111,.069),
                 (1.123,.074),(1.131,.070),(1.150,.056),(1.165,.06),(1.186,.066),
                 (1.20,.066),(1.22,.063),(1.247,.063),(1.277,.063),(1.304,.064),
                 (1.334,.062),(1.35,.058),(1.368,.051),(1.383,.036)]
        section(x,0,profile,lambda a,h,v:tint(SILK,.90+.11*sin(9*a+18*h)+.046*cos(2*a+86*h)),
                arm_weight,'Silk',28,mod=fold)
        section(x,0,[(1.018,.041),(1.022,.047),(1.026,.047),(1.046,.047),(1.051,.048),(1.059,.046)],
                'decebc',arm_weight,'Silk',21)
        for h in [1.024,1.05]:
            loop_trim(lambda t:V((x+.0475*sin(t*tau),h,-.0475*cos(t*tau))),fore,.00143,'f3e3cc',22,'Silk')
        section(x,0,[(.968,.041),(1.002,.044),(1.031,.041),(1.068,.038)],
                SKIN,fore,'Skin',19)
        # 两叶错缝肩甲，外壳向下翻边。兽面暗纹由云头、如意和点状铆钉组成。
        orb((s*.188,1.376,0),(.066,.059,.068),'242330',upper,'Hide',16,12)
        for j in range(2):
            def point(u,v,offset=0):
                a=(u-.5)*3.20
                angle=mix(-.32 if j==0 else .83,1.431 if j==0 else 1.99,v)
                rx=.099-.007*j
                z=(.066+.016*v+.009*sinp(v)-.003*j)*sin(a)
                y=1.363-.011*j+rx*cos(angle)-.047*abs(sin(a))**1.74
                x0=.169+.006*j+rx*sin(angle)*(.19+.81*abs(cos(a))**.84)
                shape=sinp(u)**2
                lip=.0064*cos(4*a)*shape+.004*shape
                y-=lip*v**5
                x0+=(.009+.006*j)*v**4*shape
                n=V((s*cos(a)*sin(angle),cos(a)*cos(angle),sin(a))).normalized()
                return V((s*x0,y,z))+n*offset
            def plate(u,v):
                patina=.4+.21*sin(17*u+2*v)+.16*cos(9*u+27*v)
                col=lerp_col('39363b','71604b',patina) if j==0 else lerp_col('151729','39343b',patina)
                return point(u,v),tint(col,.69+.45*sinp(.14+.75*u)),upper
            grid(24,11,plate,'Bronze',flip=s<0)
            for edge in [0,1]:
                grid(24,1,lambda u,v:(point(u,edge,-.005*v),BRONZE,upper),'Bronze')
                grid(11,1,lambda u,v:(point(edge,u,-.005*v),BRONZE,upper),'Bronze')
                ornament([point(edge,t/11,.001) for t in range(12)],upper,.00215,BRASS)
                ornament([point(k/24,edge,.001) for k in range(25)],upper,.0031,BRASS)
                ornament([point(k/24,edge,.0025) for k in range(25)],upper,.00136,GILT)
            for edge in [.073,.923]:
                ornament([point(k/24,edge,.0008) for k in range(25)],upper,.0011,GILT)
            for u in [.091,.22,.78,.909]:
                orb(point(u,.844,.0014),(.0036,.0036,.0036),GILT,upper,'Bronze',7,4)
            if j==0:
                for d in [-1,1]:
                    def trace(coords,r,c):
                        p=catmull([(u,v,0) for u,v in coords],24)
                        ornament([point(.5+d*a.x,a.y,.0019) for a in p],upper,r,c)
                    trace([(.0,.28),(.107,.24),(.185,.31),(.18,.39),(.136,.416),
                          (.127,.357),(.156,.35),(.209,.42),(.269,.496),(.36,.465),
                          (.393,.57),(.359,.659),(.31,.612),(.336,.562)],.0017,GILT)
                    trace([(.0,.76),(.096,.70),(.149,.592),(.18,.534),(.237,.592),(.214,.678),(.197,.636)],.00194,BRASS)
                    trace([(.0,.66),(.093,.619),(.135,.488),(.057,.41),(.018,.458),(.051,.49)],.00117,GILT)
                    for t in range(5):
                        orb(point(.5+d*(.047+.057*t),.835-.047*sin(t),.0018),
                            (.00162,.00162,.00162),BRASS,upper,'Bronze',6,4)
                p=point(.5,.522,.003)
                flower(p,-s*Z,V((s*.806,-.59,0)).normalized(),.014,upper)
            else:
                for d in [-1,1]:
                    arc=[(.004,.703),(.12,.62),(.196,.43),(.29,.429),(.31,.567),(.268,.66),(.229,.578),(.267,.525)]
                    ornament([point(.5+d*u,v,.002) for u,v in arc],upper,.0019,BRASS,n=16)
        # 水滴形袖甲、错层围带与亮铜扣。
        section(x,0,[(.814,.029),(.838,.032),(.86,.036),(.905,.039),(.948,.045),
               (.982,.048),(1.001,.048)],LEATHER,fore,'Hide',20)
        for h,r in [(.843,.037),(.879,.039),(.958,.049),(.982,.05)]:
            section(x,0,[(h-.011,r-.002),(h-.009,r),(h+.009,r),(h+.011,r-.002)],BROWN,fore,'Hide',19)
            section(x,0,[(h+.007,r+.00035),(h+.010,r+.00035)],BRASS,fore,'Bronze',14,cap=False)
        def bracer(u,v):
            a=(u-.5)*1.53
            h=.842+.132*v+(.024*v**2-.027*(1-v)**2)*sinp(u)
            radius=.039+.011*v+.006*sinp(u)
            return V((x+s*cos(a)*radius,h,radius*sin(a))),lerp_col(INK,BRONZE,.16+.29*sinp(u)),fore
        grid(12,8,bracer,'Bronze',flip=s>0)
        for u in [0,1,.50]:
            ornament([bracer(u,k/8)[0] for k in range(9)],fore,.002,GILT)
        for v in [0,1]:
            ornament([bracer(k/10,v)[0] for k in range(11)],fore,.0029,GILT)
        flower(bracer(.5,.82)[0],-s*Z,Y,.017,fore)
        for d in [-1,1]:
            arc=[(.0,.151),(.098,.21),(.242,.28),(.277,.35),(.162,.387),(.121,.329),
                 (.195,.314),(.266,.419),(.17,.569),(.06,.648)]
            ornament([bracer(.5+d*u,v)[0]+X*s*.00094 for u,v in arc],fore,.00131,BRASS,n=20)
        # 右手握剑时绕开剑柄，在收剑之后再放松手指。
        if s == 1:
            sword_hand(x, hand)
        else:
            section(x, 0, [(.753, .019, .032), (.768, .025, .042), (.795, .022, .039),
                           (.816, .023, .033), (.843, .027, .030)], LEATHER, hand, 'Hide', 17)
            tube([(x+.012,.805,-.025),(x+.029,.771,-.049),(x+.035,.752,-.052)],
                 lambda t:(.014-.004*t)*(1-.51*smooth(t,.86,1)),lambda t:SKIN if t>.5 else BROWN,hand,'Skin',9,11)
            for j in range(4):
                z=-.028+j*.019
                d=[.061,.066,.061,.054][j]
                def curl(t):
                    if t<.45:
                        return hinge(hand,'FingersL',smooth(t,0,.23)) if t<.23 else hinge('FingersL','MidL',smooth(t,.23,.45))
                    return hinge('MidL','EndsL',smooth(t,.57,.78))
                tube([(x,.772,z),(x-.006,.742,z*1.07),(x+.003,.751-d*.78,z*1.12),
                  (x+.021,.757-d,z*1.14)],lambda t:(.0103-.00284*t)*(1-.62*smooth(t,.89,1)),
                  lambda t:lerp_col(WARM,FAIR,.49+.39*sinp(t)) if t>.34 else LEATHER,
                  curl,'Skin',9,14)


def legs():
    for side,s in sign_pairs():
        x=s*.093
        thigh='Thigh'+side
        calf='Calf'+side
        foot='Foot'+side
        def w(a,h,v):
            if h>.84:
                return hinge(thigh,'Pelvis',smooth(h,.847,.974))
            return hinge(calf,thigh,smooth(h,.426,.574))
        def fold(p,a,h,v):
            k=.0035*sin(a*9+h*24)+.004*cos(3*a+51*h)
            return p+V((k*sin(a),.013*cos(3*a+22*h),-k*cos(a)))
        section(x,0,[(.352,.048),(.376,.052),(.393,.061),(.401,.068),(.412,.063),
            (.425,.079),(.439,.073),(.45,.067),(.469,.07),(.487,.062),
            (.506,.059),(.53,.069),(.546,.073),(.566,.068),(.605,.070),
            (.67,.076),(.78,.086),(.87,.091),(.926,.091),(.969,.080)],
            lambda a,h,v:lerp_col('1c2031','39394b',.6+.20*cos(a*9+h*22)),w,'Silk',15,mod=fold)
        def wrinkle(p,a,h,v):
            shift=.0039*cos(4*a+77*h)*smooth(h,.23,.117)
            return p+V((sin(a)*shift,.005*sin(2*a+h*32),-cos(a)*shift))
        section(x,.006,[(.071,.042,.048),(.095,.042,.048),(.108,.044,.046),(.139,.046,.048),
           (.148,.042,.046),(.157,.044,.052),(.169,.043,.046),(.18,.041,.048),(.19,.044,.051),
           (.259,.054,.064),(.305,.059,.067),(.359,.059,.065),(.39,.058,.063)],
           lambda a,h,v:lerp_col(LEATHER,BROWN,.56+.42*cos(2*a+h*4)),calf,'Hide',21,mod=wrinkle)
        # 皮靴分为楦面、沿条、腰窝与叠跟。前掌和后跟分别保留足底解算用的触地点。
        last = [
            (-.197, .002, .008), (-.194, .014, .015), (-.189, .025, .023),
            (-.181, .035, .030), (-.170, .043, .035), (-.156, .048, .039),
            (-.142, .050, .042), (-.129, .051, .046), (-.116, .050, .048),
            (-.106, .048, .049), (-.098, .047, .051), (-.090, .045, .053),
            (-.082, .044, .058), (-.072, .042, .065), (-.063, .041, .074),
            (-.051, .040, .090), (-.039, .040, .103), (-.024, .040, .109),
            (-.012, .041, .111), (.009, .042, .109), (.029, .041, .099),
            (.047, .037, .086), (.056, .030, .077), (.063, .017, .065),
            (.065, .003, .052)
        ]

        def welt(z):
            return .016 + .018 * smooth(z, -.120, -.017) + .0045 * smooth(z, -.165, -.198)

        def shoe(a, z, off=0):
            r, h = row(last, z)
            q = math.copysign(abs(sin(a)) ** .83, sin(a))
            ridge = .0016 * cos(327 * z + a) * exp(-((z + .092) / .023) ** 2)
            bias = -.0029 * s * smooth(z, -.11, -.18)
            y = welt(z) - .003 + (h + off + ridge) * max(0, cos(a)) ** .79
            return V((x + bias + q * (r + off), y + min(0, cos(a)) * .001, z))

        def boot(u, v):
            a = -tau * u
            z = last[round(v * (len(last) - 1))][0]
            dye = lerp_col('553935', LEATHER, .52 - .24 * cos(a) + .12 * sin(7 * a + z * 44))
            return shoe(a, z), dye, foot

        grid(24, len(last) - 1, boot, 'Hide', True, cap=True)

        def tread(z):
            return .019 * smooth(z, -.108, -.030) + .0019 * smooth(z, -.193, -.198)

        def edge(u, v):
            z, r, _ = last[round(min(u, 1-u) * 2 * (len(last) - 1))]
            lift, width, col = [
                (0, .0004, '19171d'), (.17, .0025, '211b21'), (.63, .003, '251c21'),
                (.70, .002, '32242a'), (.81, .0036, '74523b'),
                (.94, .0035, '583b2b'), (1., .0015, '3f302a')
            ][round(v * 6)]
            bias = -.0029 * s * smooth(z, -.11, -.18)
            xx = (1 if u < .5 else -1) * (r + width) if u not in (0, .5) else 0
            return V((x + bias + xx, mix(tread(z), welt(z), lift), z)), col, foot

        count = 2 * (len(last) - 1)
        grid(count, 6, edge, 'Hide', wrap=True, flip=True)

        def underside(u, v):
            l = edge(v * .5, 0)[0]
            r = edge(1 - v * .5, 0)[0]
            return mix(r, l, u), '201b22', foot

        grid(2, len(last) - 1, underside, 'Hide')
        # 叠跟前缘略内收，后缘留出滚动接触面。脚尖抬起时跟底仍与地面相接。
        heel = [(-.017, 0.), (-.017, .028), (-.015, .040), (.004, .043), (.024, .044),
                (.039, .042), (.051, .037), (.059, .030), (.063, .019), (.064, 0.)]

        def heel_edge(u, v):
            z, r = heel[round(min(u, 1-u) * 2 * (len(heel) - 1))]
            h, scale, dye = [
                (0, .92, '15141c'), (.002, .97, '15151c'), (.005, .975, '292125'),
                (.007, .984, '674839'), (.009, .987, '382729'),
                (.015, .997, '442f2b'), (.0175, 1, '614739'), (.021, 1, '261e23')
            ][round(v * 7)]
            forward = .005 * (1 - v) * smooth(z, .005, -.017)
            return V((x + (r if u < .5 else -r) * scale, h, z + forward)), dye, foot

        grid(2 * (len(heel) - 1), 7, heel_edge, 'Hide', wrap=True, cap=True, flip=True)

        def vamp(u, v):
            a = (u - .5) * pi
            z = -.195 + v * (.057 + .009 * cos(a) - .006 * cos(2 * a))
            return shoe(a, z, .0014), lerp_col('382827', '624033', .18 + .47 * sinp(u)), foot

        grid(18, 7, vamp, 'Hide', flip=True)
        for v in [.93, 1]:
            ornament([vamp(i / 18, v)[0] for i in range(19)], foot, .00088, TAN)
        # 斜跨脚背的革带与侧扣。前掌留整块蒙皮，脚背不要出现密集的等距横线。
        def strap(u, v):
            a = (u - .5) * pi
            z = -.062 + .024 * (v - .5) + .030 * sin(a) * s
            return shoe(a, z, .0034), lerp_col('50332b', LEATHER, .14 + .51 * sinp(u)), foot

        grid(17, 4, strap, 'Hide', flip=True)
        for v in [0, 1]:
            ornament([strap(i / 17, v)[0] for i in range(18)], foot, .00115, BRONZE)
        for sign in [-1, 1]:
            line = [shoe(sign * a, z, .0016) for z, a in [
                (-.130, 1.34), (-.101, 1.15), (-.047, .91), (-.006, .95), (.037, .95), (.055, 1.18)]]
            ornament(line, foot, .00105, TAN, n=18)
        buckle_at = V((x + .045 * s, .068, -.039))
        up = V((0, .93, -.367)).normalized()
        sideway = V((0, .367, .93)).normalized()
        frame = [buckle_at + up * y + sideway * z for y, z in [
            (.014, -.009), (.014, .009), (.012, .012), (-.012, .012), (-.014, .009),
            (-.014, -.009), (-.012, -.012), (.012, -.012), (.014, -.009)]]
        ornament(frame, foot, .00225, BRASS, n=20)
        ornament([buckle_at - up * .014, buckle_at + up * .005], foot, .00165, GILT)
        for level,r,d in [(.122,.047,.053),(.342,.063,.071),(.384,.062,.069)]:
            section(x,.006,[(level-.018,r-.003,d-.003),(level-.015,r,d),(level+.014,r,d),
                (level+.016,r-.002,d-.002)],BROWN,calf,'Hide',20)
            for off in [-.014,.014]:
                loop_trim(lambda t:V((x+r*sin(t*tau),level+off,.006-d*cos(t*tau))),calf,.0017,BRASS,14)
            flower(V((x+s*r,level,.001)),-Z*s,Y,.019,calf)
        def shin(u,v):
            a=(u-.5)*1.36
            r=.045+.019*v
            y=.159+.17*v+.03*sinp(u)*v
            return V((x+r*sin(a),y,.006-(r+.009)*cos(a))),lerp_col(LEATHER,BRONZE,.23+.1*sinp(u)),calf
        grid(12,5,shin,'Hide',flip=True)
        for u in [0,1]:
            ornament([shin(u,t)[0] for t in [0,1]],calf,.0018,BRASS)
        ornament([shin(t/10,1)[0] for t in range(11)],calf,.0025,GILT)
        for sign in [-1,1]:
            scroll=[(.50,.121),(.42,.551),(.30,.704),(.242,.817),(.34,.894),
                    (.43,.875),(.43,.813),(.345,.804)]
            ornament([shin(.5+(a-.5)*sign,v)[0]-Z*.0012 for a,v in scroll],calf,.00145,BRASS,n=17)


def weapon():
    w='Jian'
    anchor=bones[w][1]
    def p(x,y,z):
        return anchor+V((x,y,z))
    # 刀脊两侧不同明度，钝面与亮刃有清楚分界。
    blade=[(.108,.028,.009),(.155,.025,.009),(.262,.0225,.007),
        (.88,.0175,.005),(.993,.012,.004),(1.105,.00066,.00034)]
    cross=[(-1,.0,'fcfcff'),(-.72,.32,'b5d0db'),(-.17,.79,'f8feff'),(0,1,'a2bacd'),(.14,.82,'688598'),(.78,.3,'a9c4d3'),(1,0,'f8ffff')]
    for s in [-1,1]:
        def steel(u,v):
            h,r,d=blade[round(v*(len(blade)-1))]
            x,y,c=cross[round(u*(len(cross)-1))]
            return p(x,y*d*s,-h)+X*(x*r-x),c,w
        grid(len(cross)-1,len(blade)-1,steel,'Steel',flip=s<0,soft=False)
        for offset in [-.012,.012]:
            ornament([p(offset,s*.008,-.15),p(offset*.87,s*.007,-.291),p(offset*.46,s*.005,-.657)],
                 w,.00105,'5be9e3',mat='Runes')
    # 龙纹双翼剑格与三枚剑势金叶。
    tube([p(0,0,.159),p(0,0,-.102)],.0145,'172033',w,'Silk',10)
    for k in range(10):
        z=.143-k*.0225
        pts=[p(.0154*sin(t*tau/11),.0154*cos(t*tau/11),z-.02*t/11) for t in range(12)]
        ornament(pts,w,.00265,TAN if k%2 else BRONZE,mat='Silk')
    for level in [.144,.137,-.071,-.086,-.117,-.131]:
        tube([p(0,0,level-.0045),p(0,0,level+.0045)],.0195,GILT,w,'Bronze',12)
    orb(p(0,0,.169),(.027,.023,.028),GILT,w,'Bronze',12,7)
    for s in [-1,1]:
        path=[p(.022*s,0,-.11),p(.042*s,0,-.102),p(.073*s,0,-.108),
              p(.081*s,0,-.124),p(.065*s,0,-.137),p(.051*s,0,-.128)]
        tube(path,lambda t:.013-.006*t,GILT,w,'Bronze',8,n=13)
        tube([p(0,0,-.108),p(.046*s,0,-.136),p(.058*s,0,-.16)],lambda t:.017-.014*t,GILT,w,'Bronze',8,n=7)
    orb(p(0,0,-.111),(.037,.023,.034),BRONZE,w,'Bronze',12,7)
    for i,x in enumerate([-.039,0,.039]):
        for s in [-1,1]:
            disc(p(x,.017*s+(.008*s if i==1 else 0),-.111),X,s*Z,.012,.017,w,'ffce70','Leaf'+str(i+1),9)
    q=p(0,0,.157)
    tube([q,q+V((.019,-.035,.062)),q+V((.012,-.071,.12))],.0036,RED,'Pendent','Tassel',6,n=8)
    orb(q+V((.012,-.071,.12)),(.011,.011,.011),GLINT,'Pendent','Tassel',8,6)
    tube([q+V((.012,-.071,.12)),q+V((.011,-.129,.218))],lambda u:.007+.009*u,RED,'Pendent','Tassel',9)
    # 佩剑鞘沿左髋斜背，口部内层向下留空。
    a=bones['Sheath'][1]
    direction=V((-.148,-.559,.82)).normalized()
    right=direction.cross(X).normalized()
    other=direction.cross(right).normalized()
    def hull(u,v):
        r=mix(.032,.021,v)
        p=a+v*1.018*direction+right*r*cos(tau*u)+other*.70*r*sin(tau*u)
        return p,lerp_col(INK,INDIGO,.34*cos(tau*u)+.48),'Sheath'
    grid(12,5,hull,'Silk',True)
    for t in [.0,.024,.116,.143,.26,.92,.95,.99]:
        tube([a+direction*(t*1.018),a+direction*(t*1.018+.014)],mix(.034,.024,t),GILT,'Sheath','Bronze',12,
            axis=right,flatten=.74,cap=t>.03)
    for sign in [-1,1]:
        ornament([hull(u,j/5)[0] for j in range(6) for u in [.25 if sign==1 else .75]],'Sheath',.0013,BRASS)

