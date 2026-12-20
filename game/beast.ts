import * as T from 'three'

/**
 * 负钟兽、山门石狮与独立的古钟。局部向前是 -Z。
 * 以关节为粒度构建合并网格，铜、角质、鬃毛等表面参数存入顶点。
 */
export interface BeastState {
  time: number
  dt: number
  speed: number
  action: string
  t: number
  broken?: number
  cracked?: number
  exposed?: number
  /** 碎甲特写权重。固定在 1 时前爪扎地、另一爪悬起，完整覆盖当前战斗动作。 */
  shatter?: number
  side?: 'left' | 'right' | 1 | 2
  phase?: number
  flash?: number
  free?: boolean
}

const V = T.Vector3
const { sin, cos, PI, abs, max, min, sqrt } = Math
const TAU = 2 * PI,
  EPS = 0.00015
const sat = (t: number) => max(0, min(1, t))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (a: number, b: number, t: number) => {
  t = sat((t - a) / (b - a))
  return t * t * (3 - 2 * t)
}
const pulse = (a: number, b: number, c: number, t: number) => smooth(a, b, t) * (1 - smooth(b, c, t))
type Vec = [number, number, number]
type Knot = [number, number, number, number, number?, number?]
type Pigment = { color: T.Color; metal: number; rough: number; fire: number; type: number }
const dye = (rgb: number, metal = 0, rough = 0.72, fire = 0, type = 0): Pigment => ({
  color: new T.Color(rgb),
  metal,
  rough,
  fire,
  type,
})
const skin = dye(0x373a4b, 0.052, 0.634),
  muscle = dye(0x47495e, 0.055, 0.647)
const ink = dye(0x10111c),
  nose = dye(0x241e28, 0.04, 0.4),
  gut = dye(0x381b22),
  tongue = dye(0xa14b50, 0.01, 0.46)
const gum = dye(0x6e3633, 0.01, 0.51),
  tusk = dye(0xffeac1, 0.1, 0.36),
  claw = dye(0xddcdb5, 0.1, 0.37)
const fur = dye(0xeee6e8, 0.015, 0.67),
  tuft = dye(0xfff3eb, 0.02, 0.58),
  under = dye(0x9b9db7, 0.035, 0.73),
  pearl = dye(0xceccde, 0.025, 0.66)
const brass = dye(0xc58f57, 0.528, 0.352),
  gold = dye(0xe8bd80, 0.485, 0.313),
  antique = dye(0x82533d, 0.46, 0.401),
  patina = dye(0x544d49, 0.5, 0.468)
const dark = dye(0x2c2529, 0.43, 0.51),
  iron = dye(0x494048, 0.49, 0.443),
  bronze = dye(0x785343, 0.53, 0.415)
const wood = dye(0x673732, 0.048, 0.697),
  silk = dye(0xad312c, 0.035, 0.586),
  red = dye(0x791b22, 0.02, 0.718),
  cord = dye(0xd64624, 0.034, 0.575, 0.09)
const amber = dye(0xff8e16, 0.03, 0.33, 2.8, 1),
  white = dye(0xffe8a8, 0.02, 0.25, 3.5, 1)
const vein = dye(0xff8b1f, 0.05, 0.34, 1.6, 2),
  knotFire = dye(0xff5535, 0.06, 0.4, 1.65, 2)
const granite = dye(0x687b81, 0.05, 0.92),
  slate = dye(0x475a66, 0.01, 0.83),
  jasper = dye(0x9ba9a9, 0.05, 0.85)
const warm = Array.from([-1, 1], (s) => dye(0xd09854, 0.477, 0.367, 0.027, s < 0 ? 3 : 4))

// 一张无外部依赖的平铺材质。RGB 分别记录发丝走向、鱼鳞凹凸和铜锈，A 留给铸纹高光。
let gardenTexture: T.DataTexture
function patinaMap() {
  if (gardenTexture) return gardenTexture
  const size = 512,
    pixels = new Uint8Array(size * size * 4)
  let seed = 10013
  const field = new Float32Array(size * size)
  for (let i = 0; i < field.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    field[i] = seed / 4294967296
  }
  const noise = (x: number, y: number, nx: number, ny: number) => {
    x *= nx
    y *= ny
    const i = Math.floor(x),
      j = Math.floor(y),
      u = x - i,
      v = y - j
    const get = (a: number, b: number) => field[(a & (nx - 1)) + size * (b & (ny - 1))]
    return mix(mix(get(i, j), get(i + 1, j), u), mix(get(i, j + 1), get(i + 1, j + 1), u), v)
  }
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const k = (j * size + i) * 4,
        u = i / size,
        v = j / size
      const fine = field[j * size + i],
        rough = noise(u, v, 64, 64)
      const drift = u + 0.009 * sin(TAU * (u * 3 + v)) + 0.006 * sin(TAU * (v * 2 - u))
      const marbling = 0.5 + 0.5 * cos(TAU * (drift * 7 + 0.14 * sin(TAU * (drift * 3 + v))))
      const lines = 0.34 * noise(drift, v, 64, 4) + 0.39 * noise(drift, v, 256, 8) + 0.27 * noise(drift, v, 16, 4)
      pixels[k] = Math.round(255 * sat(0.65 * lines + 0.34 * marbling + 0.08 * fine))
      const row = Math.floor(v * 4),
        stagger = u * 4 + 0.5 * (row % 2) + 0.052 * sin(TAU * v * 3) + 0.021 * sin(TAU * u * 8)
      const x = abs(stagger - Math.floor(stagger) - 0.5) * 2
      const y =
        v * 4 -
        row -
        (0.736 - 0.451 * x * x - 0.053 * x + 0.023 * sin(TAU * (u * 9 - v * 2)) + 0.008 * (rough - 0.5))
      const flank = smooth(0.86, 1, x) * (1 - smooth(-0.156, 0.044, y))
      const sample =
        0.416 +
        0.066 * rough +
        0.11 * lines -
        0.379 * Math.exp(-y * y * 97) -
        0.143 * flank +
        0.34 * Math.exp(-(y + 0.114) * (y + 0.114) * 179) +
        0.048 * sin(TAU * (stagger - v * 2))
      pixels[k + 1] = Math.round(255 * sat(sample))
      const rust =
        0.31 * noise(u, v, 8, 8) +
        0.2 * noise(u, v, 16, 16) +
        0.16 * rough +
        0.19 * fine +
        0.14 * noise(u, v, 128, 128)
      pixels[k + 2] = Math.round(255 * sat(rust))
      pixels[k + 3] = Math.round(255 * sat((sample - 0.654) * 7.5))
    }
  // 铸件上短而断续的刀痕。打入氧化通道，可和磨损、打磨方向统一着色。
  for (let i = 0; i < 277; i++) {
    const x = field[i] * size,
      y = field[i + 550] * size,
      a = TAU * field[i + 900],
      length = 6 + 57 * field[i + 1500] ** 2
    for (let j = 0; j < length; j++) {
      const b = (Math.round(x + j * cos(a)) & (size - 1)) + size * (Math.round(y + j * sin(a)) & (size - 1))
      const k = 4 * b + 2
      pixels[k] = min(255, pixels[k] + sin((PI * j) / length) * (field[b] * 67 + 32))
    }
  }
  const texture = new T.DataTexture(pixels, size, size)
  texture.generateMipmaps = true
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.magFilter = T.LinearFilter
  texture.needsUpdate = true
  gardenTexture = texture
  return texture
}

// 失蜡铸钟的篆纹母版。三种不同面板沿圆周交替排列，浮雕高度、磨亮边缘
// 和周边暗痕分别存入同一张贴图，在钟体的实际柱面坐标上取样。
const castIron = dye(0x524b49, 0.453, 0.48),
  pauldrons = dye(0x6e5749, 0.478, 0.449)
let matrixTexture: T.Texture
function casting() {
  if (matrixTexture) return matrixTexture
  if (typeof document === 'undefined') return patinaMap()
  const size = 1152
  const panel = 384,
    canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.strokeStyle = 'white'
  ctx.fillStyle = 'black'
  ctx.fillRect(0, 0, size, size)
  ctx.scale(1, size / 1700)
  ctx.translate(0, -300)
  const line = (xy: number[], w = 9) => {
    ctx.lineWidth = w
    ctx.beginPath()
    ctx.moveTo(xy[0], xy[1])
    for (let i = 2; i < xy.length; i += 2) ctx.lineTo(xy[i], xy[i + 1])
    ctx.stroke()
  }
  const arc = (xy: number[], w = 9) => {
    ctx.beginPath()
    ctx.moveTo(xy[0], xy[1])
    ctx.lineWidth = w
    for (let i = 2; i < xy.length; i += 6)
      ctx.bezierCurveTo(xy[i], xy[i + 1], xy[i + 2], xy[i + 3], xy[i + 4], xy[i + 5])
    ctx.stroke()
  }
  const frame = (x: number, y: number, w: number, h: number, r: number, width: number) => {
    ctx.lineWidth = width
    ctx.beginPath()
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r)
    else ctx.rect(x, y, w, h)
    ctx.stroke()
  }
  const disc = (x: number, y: number, r: number, w: number) => {
    ctx.lineWidth = w
    ctx.beginPath()
    ctx.arc(x, y, r, 0, TAU)
    ctx.stroke()
  }
  // 六道印模各有自己的笔势，构成成对的铸字而不借用字体。
  const marks = [
    [
      [4, 43, 18, 20, 72, 20, 72, 49, 55, 49, 55, 37],
      [43, 5, 43, 72, 65, 93, 86, 81, 86, 67],
      [7, 56, 29, 56, 29, 83, 9, 83, 9, 71],
    ],
    [
      [14, 4, 13, 31, 35, 31, 35, 18, 28, 18],
      [47, 11, 47, 33, 76, 33, 76, 12, 63, 12, 63, 22],
      [5, 46, 39, 46, 39, 72, 12, 72, 12, 58, 23, 58],
      [48, 49, 71, 49, 88, 64, 78, 87, 62, 75],
      [48, 59, 48, 87, 33, 91],
    ],
    [
      [47, 4, 47, 23, 17, 23, 17, 38, 34, 38],
      [56, 16, 77, 16, 77, 43, 61, 43, 61, 32],
      [4, 49, 48, 49, 48, 72, 32, 72, 32, 59],
      [17, 61, 17, 86, 58, 86, 58, 54, 88, 54, 88, 87, 76, 87],
    ],
    [
      [6, 19, 39, 19, 39, 40, 17, 40, 17, 29, 28, 29],
      [54, 9, 54, 32, 83, 32, 83, 9, 72, 9, 72, 21],
      [6, 54, 88, 54],
      [22, 62, 22, 89, 9, 89, 9, 78],
      [45, 60, 45, 78, 35, 93],
      [67, 62, 67, 85, 86, 85, 86, 70],
    ],
    [
      [6, 15, 18, 27, 18, 48, 7, 48],
      [30, 5, 30, 43, 66, 43, 66, 16, 43, 16, 43, 31, 57, 31],
      [77, 7, 77, 52, 52, 52],
      [46, 64, 46, 91, 12, 91, 12, 65, 31, 65, 31, 79, 24, 79],
      [62, 62, 64, 86, 86, 86, 86, 71],
    ],
    [
      [8, 19, 24, 4, 42, 19, 24, 34, 24, 19],
      [51, 12, 87, 12, 87, 42, 68, 42, 68, 27, 77, 27],
      [14, 48, 37, 48, 37, 78, 16, 78, 16, 62],
      [53, 29, 53, 55, 76, 55, 76, 86, 42, 86],
      [42, 38, 42, 56],
    ],
  ]
  for (let p = 0; p < 3; p++) {
    ctx.save()
    ctx.translate(p * panel, 0)
    for (let k = 0; k < 2; k++) {
      ctx.save()
      ctx.translate(k * 192, 0)
      // 上缘的山字形回纹。
      line([0, 666, 21, 666, 21, 594, 91, 594, 91, 646, 52, 646, 52, 618, 68, 618], 10)
      line([192, 666, 169, 666, 169, 735, 103, 735, 103, 679, 141, 679, 141, 707, 122, 707], 10)
      line([10, 737, 77, 737, 77, 674, 47, 674, 47, 692, 61, 692], 7)
      line([107, 591, 161, 591, 161, 632, 128, 632, 128, 614, 146, 614], 7)
      line([0, 894, 21, 859, 76, 859, 76, 909, 42, 909, 42, 882, 59, 882], 7)
      line([192, 891, 168, 915, 105, 915, 105, 861, 141, 861, 141, 889, 124, 889], 7)
      // 钟口云气带。
      arc(
        [1, 1810, 59, 1810, 58, 1688, 112, 1688, 164, 1688, 182, 1749, 139, 1751, 104, 1756, 110, 1713, 136, 1722],
        11
      )
      arc([0, 1842, 65, 1842, 72, 1768, 106, 1789, 137, 1806, 111, 1848, 93, 1822], 7)
      line([152, 1805, 152, 1844, 181, 1844, 181, 1795], 8)
      ctx.restore()
    }
    frame(17, 1006, panel - 34, 502, 19, 12)
    frame(35, 1029, panel - 70, 457, 10, 5)
    for (const x of [51, 333]) for (const y of [1052, 1464]) disc(x, y, 6, 5)
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 2; i++) {
        ctx.save()
        ctx.translate(62 + i * 145, 1063 + j * 138)
        ctx.scale(1.36, 1.31)
        const mark = marks[(i * 3 + p + j * 2) % marks.length]
        for (const stroke of mark) line(stroke, 7.6)
        ctx.restore()
      }
    // 顶部篆带与地纹。
    line([0, 1578, 71, 1578, 71, 1549, 44, 1549, 44, 1562], 6)
    line([87, 1541, 87, 1583, 116, 1583, 116, 1559], 5)
    arc([121, 1552, 141, 1523, 172, 1556, 188, 1552, 232, 1546, 216, 1581, 251, 1578], 7)
    line([257, 1591, 257, 1548, 306, 1548, 306, 1588, 281, 1588, 281, 1568], 6)
    line([384, 1578, 354, 1578, 354, 1548, 329, 1548, 329, 1571], 7)
    arc([3, 481, 103, 478, 113, 420, 161, 449, 186, 465, 161, 492, 154, 472], 8)
    arc([381, 481, 271, 478, 272, 420, 223, 449, 199, 465, 224, 494, 231, 472], 8)
    ctx.restore()
  }
  const textureCanvas = document.createElement('canvas')
  textureCanvas.width = textureCanvas.height = size
  const out = textureCanvas.getContext('2d')!
  out.fillStyle = 'black'
  out.fillRect(0, 0, size, size)
  // 不同宽度的高斯模糊层为纹根和高点留下圆角。
  out.filter = 'blur(5px)'
  out.drawImage(canvas, 0, 0)
  out.globalAlpha = 0.721
  out.filter = 'blur(1.7px)'
  out.drawImage(canvas, 0, 0)
  out.globalAlpha = 0.271
  out.filter = 'none'
  out.drawImage(canvas, 0, 0)
  const tex = new T.CanvasTexture(textureCanvas)
  tex.flipY = false
  tex.anisotropy = 4
  tex.wrapS = T.RepeatWrapping
  matrixTexture = tex
  return tex
}

function beastMaterial() {
  const mat = new T.MeshStandardMaterial({ vertexColors: true })
  const state = new T.Vector4(0, 0, 0, 0)
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.beastState = { value: state }
    shader.uniforms.lionSurface = { value: patinaMap() }
    shader.uniforms.lionEngraving = { value: casting() }
    shader.vertexShader =
      'attribute vec4 alloy;\nattribute vec3 cut;\nvarying vec3 vCast;\nvarying vec3 vBasis;\nvarying vec4 vAlloy;\nvarying vec3 vCut;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvAlloy=alloy; vCut=cut; vCast=position; vBasis=normal;'
      )
    shader.fragmentShader =
      'varying vec3 vCast;\nvarying vec3 vBasis;\nvarying vec4 vAlloy;\nvarying vec3 vCut;\nuniform vec4 beastState;\nuniform sampler2D lionSurface;\nuniform sampler2D lionEngraving;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
        #include <color_fragment>
        float area=vCut.z;
        vec3 weights=abs(vBasis);
        weights=weights*weights;
        weights/=max(.0001,weights.x+weights.y+weights.z);
        vec3 partUV=vCast*1.14;
        // 局部三向投影的磨损不会在铆钉极点和长窄铸线处拉长。
        float grit=texture2D(lionSurface,partUV.zy).b*weights.x
          +texture2D(lionSurface,partUV.xz).b*weights.y
          +texture2D(lionSurface,partUV.xy).b*weights.z;
        vec4 filigree=texture2D(lionSurface,vCut.xy);
        float relief=(grit-.5)*.00153;
        float coatRough=(grit-.5)*.563;
        if (area>5.5) {
          vec2 engravedUV=vec2(atan(vCast.x,vCast.z)*.63661977237+.145,(-vCast.y-.3)/1.7);
          if(area>6.5) engravedUV=vCut.xy;
          float seal=texture2D(lionEngraving,engravedUV).r;
          float goldLine=smoothstep(.238,.763,seal+.312*(grit-.54));
          float stain=smoothstep(.421,.772,filigree.b*.42+.58*grit);
          vec3 weathered=diffuseColor.rgb*(.18+grit*1.462)+vec3(.032,.052,.045)*stain;
          vec3 gild=vec3(.426,.217,.073)*(.464+grit*.902);
          diffuseColor.rgb=mix(weathered,gild,goldLine)+vec3(.119,.056,.02)*smoothstep(.631,.785,grit);
          relief+=seal*.0089;
          coatRough-=.092*goldLine;
        } else if (area>4.5) {
          float strands=.5+.5*sin(vCut.x*97.+vCut.y*9.84+filigree.r*1.64);
          float flecks=.5+.5*sin(vCut.x*347.+vCut.y*87.4);
          float fibre=.482*filigree.r+.267*strands+.131*flecks+.12*grit;
          diffuseColor.rgb*=.112+1.637*fibre;
          relief+=.0009*(fibre-.5);
        } else if (area>3.5) {
          float mica=smoothstep(.623,.789,grit);
          float moss=smoothstep(.524,.743,filigree.b)*smoothstep(-.62,.496,vBasis.y);
          diffuseColor.rgb*=.221+grit*1.478;
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.037,.079,.048),moss*.536);
          diffuseColor.rgb+=vec3(.123,.119,.092)*mica;
          relief=relief*2.63+.00251*(filigree.b-.5)-.0023*mica;
        } else if (area>2.5) {
          float luster=smoothstep(.59,.795,grit);
          float stain=smoothstep(.53,.76,filigree.b*.42+.58*grit);
          float verdigris=smoothstep(.591,.751,grit*.329+filigree.b*.671);
          diffuseColor.rgb*=.37+1.17*grit;
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.031,.043,.04),verdigris*.746);
          diffuseColor.rgb+=vec3(.154,.063,.012)*stain+vec3(.176,.097,.036)*luster;
          relief+=.00124*(filigree.b-.5)-luster*.00162;
          coatRough-=luster*.147;
        } else if (area>1.5) {
          float gilding=filigree.a*smoothstep(.492,.68,grit);
          diffuseColor.rgb*=max(.034,1.648*filigree.g+.96*(grit-.4));
          diffuseColor.rgb+=vec3(.228,.096,.028)*gilding;
          relief+=.0064*(filigree.g-.5)+.00049*gilding;
        } else if (area>.5) {
          diffuseColor.rgb*=.158+1.354*filigree.r+.082*grit;
          diffuseColor.rgb+=vec3(.016,.014,.028)*(1.-filigree.r);
          relief=.0023*(filigree.r-.5);
        } else {
          diffuseColor.rgb*=.46+grit*1.075;
          coatRough*=.731;
        }
      `
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
        vec3 du=dFdx(vViewPosition),dv=dFdy(vViewPosition);
        vec3 eu=cross(dv,normal),ev=cross(normal,du);
        float det=dot(du,eu);
        vec3 grad=sign(det)*(dFdx(relief)*eu+dFdy(relief)*ev);
        normal=normalize(normal+grad/max(.000000007,abs(det)));
      `
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(vAlloy.y+coatRough,.214,.96);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vAlloy.x;')
        .replace(
          '#include <emissivemap_fragment>',
          `
        float shine=vAlloy.z;
        float part=vAlloy.w;
        if(part>2.5) shine+=part<3.5?beastState.y:beastState.z;
        else if(part>1.5) shine*=max(0.,beastState.w);
        else if(part>.5){
          if(beastState.w<0.){
            // 解缚后眼睛从琥珀火色转为碧玉。
            diffuseColor.rgb=vec3(.075,.418,.37)*(.84+.58*diffuseColor.g);
            shine*=.461;
          } else shine*=.7+.34*beastState.w;
        }
        totalEmissiveRadiance+=diffuseColor.rgb*shine;
        totalEmissiveRadiance+=(.32+diffuseColor.rgb)*vec3(1.,.61,.30)*beastState.x;
      `
        )
        .replace(
          '#include <opaque_fragment>',
          `
        // 细窄边缘补光让逆光下的毛束、甲片保持分层。
        float graz=1.-max(0.,dot(normal,normalize(vViewPosition)));
        outgoingLight+=diffuseColor.rgb*(.025+.14*graz*graz)+vAlloy.x*vec3(.046,.029,.013);
        #include <opaque_fragment>`
        )
  }
  mat.customProgramCacheKey = () => 'guardian.v3'
  return { mat, state }
}

// 管状曲面按中心线平行输运截面方向，避免鬃毛在拐弯处突然翻面。
class Forge {
  pos: number[] = []
  col: number[] = []
  alloy: number[] = []
  index: number[] = []
  cut: number[] = []
  tu = 0
  tv = 0
  grain = 0
  tension?: Float32Array[]
  constructor(public stone = false) {}
  pt(x: number, y: number, z: number, p: Pigment, shade = 1) {
    this.pos.push(x, y, z)
    const c = p.color
    this.col.push(c.r * shade, c.g * shade, c.b * shade)
    this.alloy.push(p.metal, p.rough, p.fire, p.type)
    if (p === fur || p === tuft || p === pearl || p === under) this.cut.push(this.tu * 1.726, this.tv * 0.648, 1)
    else if (this.grain > 0 && (p === skin || p === muscle))
      this.cut.push(this.tu * this.grain * 1.181, this.tv * (this.grain > 3 ? 6.45 : 2.804), 2)
    else if (p === castIron) this.cut.push(this.tu * 3.7, this.tv * 2.1, 6)
    else if (p === pauldrons) this.cut.push(this.tu, this.tv, 7)
    else if (p.metal > 0.32) this.cut.push(this.tu * 2.5, this.tv * 1.5, 3)
    else if (p === granite || p === jasper || p === slate) this.cut.push(this.tu * 2, this.tv * 2, 4)
    else if (p === red || p === silk || p === cord) this.cut.push(this.tu * 0.51, this.tv * 3, 5)
    else this.cut.push(this.tu, this.tv, 0)
  }
  strip(rows: number, n: number, draw: (i: number, j: number, a: number) => void, closed = true, inward = false) {
    const start = this.pos.length / 3
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < n; j++) {
        this.tu = abs(1 - (2 * j) / n)
        this.tv = i / (rows - 1)
        draw(i, j, (j * TAU) / n)
        if (!i || (!closed && j === n - 1)) continue
        const a = start + (i - 1) * n + j,
          b = start + (i - 1) * n + ((j + 1) % n)
        if (inward) this.index.push(a, a + n, b, a + n, b + n, b)
        else this.index.push(a, b, a + n, a + n, b, b + n)
      }
  }
  // X 椭球宽，Y 高，Z 深。以真实顶点颜色压暗下缘和关节窝。
  ell(c: Vec, r: Vec, p: Pigment, n = 14, m = 9, rot?: Vec, shade = 1) {
    if (this.stone) {
      n = max(6, Math.round(n * 0.68))
      m = max(4, Math.round(m * 0.68))
    }
    const q = rot ? new T.Quaternion().setFromEuler(new T.Euler(...rot)) : null
    const v = new V()
    this.strip(m + 1, n, (i, _j, a) => {
      const b = (i / m - 0.5) * (PI - 2 * EPS),
        d = cos(b)
      v.set(r[0] * sin(a) * d, r[1] * sin(b), r[2] * cos(a) * d)
      if (q) v.applyQuaternion(q)
      this.pt(c[0] + v.x, c[1] + v.y, c[2] + v.z, p, shade * (0.84 + 0.16 * sin(b)))
    })
  }
  pipe(path: Knot[], p: Pigment, n = 8, steps = 1, axis: Vec = [1, 0, 0], flute = 0, distinct = false) {
    if (this.stone && !distinct) {
      n = max(4, Math.round(n * 0.7))
      steps = max(1, Math.round(steps * 0.6))
    }
    if (
      (p === granite ||
        p === slate ||
        p === muscle ||
        p === skin ||
        p === tuft ||
        p === fur ||
        p === pearl ||
        p === under) &&
      n % 2
    )
      n++
    const k = path.length - 1,
      markers: Knot[] = []
    for (let i = 0; i <= k * steps; i++) {
      const m = Math.floor(i / steps),
        f = i / steps - m
      const g = (j: number) => {
        const at = (idx: number) => path[idx][j] ?? (j === 4 ? path[idx][3] : 1)
        const a = at(max(0, m - 1)),
          b = at(m),
          c = at(min(k, m + 1)),
          d = at(min(k, m + 2))
        return f === 0 ? b : b + f * 0.5 * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))
      }
      markers.push([g(0), g(1), g(2), g(3), path[m][4] == null ? g(3) : g(4), path[m][5] == null ? 1 : g(5)])
    }
    const u = new V(...axis),
      v = new V(),
      t = new V(),
      a = new V()
    this.strip(markers.length, n, (i, j, theta) => {
      const [x, y, z, w, h, shade] = markers[i]
      if (j === 0) {
        const prev = markers[max(0, i - 1)],
          next = markers[min(markers.length - 1, i + 1)]
        t.set(next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]).normalize()
        u.addScaledVector(t, -t.dot(u))
        if (u.lengthSq() < 1e-6)
          u.set(abs(t.x) < 0.8 ? 1 : 0, abs(t.x) < 0.8 ? 0 : 1, 0).addScaledVector(t, -u.dot(t))
        u.normalize()
        v.crossVectors(t, u).normalize()
      }
      const wavy = flute ? cos(theta * (n > 9 ? 5 : 3) + i * 0.14) : 0
      const scale = 1 + flute * wavy
      a.set(x, y, z)
        .addScaledVector(u, max(w, EPS) * cos(theta) * scale)
        .addScaledVector(v, max(h!, EPS) * sin(theta) * scale)
      this.pt(a.x, a.y, a.z, p, shade! * (0.9 + (0.1 * (a.y - y)) / max(w, h!, EPS)) * (1 + 1.8 * flute * wavy))
    })
  }
  ring(y: number, x: number, z: number, r: number, w: number, p: Pigment, n = 28, k = 5) {
    const curve: Knot[] = []
    for (let i = 0; i <= n; i++) curve.push([x + sin((TAU * i) / n) * r, y, z + cos((TAU * i) / n) * r, w])
    this.pipe(curve, p, k, 1, [0, 1, 0])
  }
  lathe(profile: number[][], p: Pigment, n = 40) {
    this.strip(profile.length, n, (i, _j, a) => {
      const [y, r, b = 1] = profile[i]
      this.pt(sin(a) * r, y, cos(a) * r, p, b)
    })
  }
  rope(from: Vec, to: Vec, r: number, turns: number, count = 2) {
    const t = new V(...to).sub(new V(...from)).normalize()
    const u = new V(0, 0, 1)
    if (abs(t.z) > 0.92) u.set(1, 0, 0)
    const v = new V().crossVectors(t, u).normalize()
    u.crossVectors(v, t)
    const n = Math.ceil(turns * (count === 3 ? 5 : 6))
    for (let strand = 0; strand < count; strand++) {
      const path: Knot[] = []
      for (let i = 0; i <= n; i++) {
        const f = i / n,
          a = f * TAU * turns + (TAU * strand) / count
        const rad = count === 2 ? r * 0.361 : r * 0.431
        const c = new V(...from)
          .lerp(new V(...to), f)
          .addScaledVector(u, rad * cos(a))
          .addScaledVector(v, rad * sin(a))
        const thick = count === 2 ? r * 0.643 : r * 0.574
        path.push([c.x, c.y, c.z, thick, thick, strand === 2 ? 1.296 : 1])
      }
      this.pipe(path, strand ? red : silk, 5)
    }
  }
  finish() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.col, 3))
    g.setAttribute('alloy', new T.Float32BufferAttribute(this.alloy, 4))
    g.setAttribute('cut', new T.Float32BufferAttribute(this.cut, 3))
    g.setIndex(this.index)
    if (this.tension) {
      g.morphTargetsRelative = true
      g.morphAttributes.position = this.tension.map((x) => new T.BufferAttribute(x, 3))
    }
    g.computeVertexNormals()
    g.computeBoundingSphere()
    return g
  }
}

const cached = new Map<string, T.BufferGeometry>()
function build(
  parent: T.Object3D,
  material: T.Material,
  name: string,
  stone: boolean,
  draw: (f: Forge) => void,
  key = name
) {
  const id = (stone ? 'stone/' : 'beast/') + key
  if (!cached.has(id)) {
    const f = new Forge(stone)
    draw(f)
    cached.set(id, f.finish())
  }
  const mesh = new T.Mesh(cached.get(id)!, material)
  mesh.name = name
  mesh.castShadow = mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}
const group = (parent: T.Object3D, name: string, c: Vec = [0, 0, 0]) => {
  const g = new T.Group()
  g.name = name
  g.position.set(...c)
  parent.add(g)
  return g
}
const sides = [-1, 1]

// 铜钟曲面

function bellShell(f: Forge) {
  // 钟口翻边、内壁和敲击区都有实厚，俯仰时可以看到内膛。
  f.lathe(
    [
      [-1.99, 1.013, 0.89],
      [-1.96, 1.03],
      [-1.9, 1.022],
      [-1.84, 0.975, 0.88],
      [-1.755, 0.947],
      [-1.66, 0.913],
      [-1.57, 0.902, 0.65],
      [-1.51, 0.88],
      [-0.97, 0.803],
      [-0.91, 0.79, 0.64],
      [-0.79, 0.77],
      [-0.55, 0.73],
      [-0.45, 0.687, 0.84],
      [-0.39, 0.613],
      [-0.32, 0.41],
      [-0.312, 0.002, 0.78],
    ],
    castIron,
    64
  )
  f.lathe(
    [
      [-0.38, 0.002, 0.1],
      [-0.48, 0.55, 0.16],
      [-0.72, 0.64, 0.22],
      [-1.26, 0.75, 0.32],
      [-1.76, 0.84, 0.42],
      [-1.97, 0.933, 0.56],
      [-2.005, 0.94, 0.83],
      [-2.006, 1.007],
      [-1.983, 1.025],
    ],
    bronze,
    48
  )
  for (const [y, r, w] of [
    [-1.979, 1.007, 0.03],
    [-1.893, 1.014, 0.016],
    [-1.64, 0.917, 0.023],
    [-1.56, 0.907, 0.017],
    [-0.965, 0.806, 0.022],
    [-0.788, 0.777, 0.025],
    [-0.535, 0.73, 0.018],
    [-0.39, 0.62, 0.017],
  ]) {
    f.ring(y, 0, 0, r, w, brass, 40)
  }
  f.lathe(
    [
      [-1.63, 0.91, 0.82],
      [-1.608, 0.917],
      [-1.567, 0.901],
    ],
    castIron
  )
  f.lathe(
    [
      [-0.954, 0.802],
      [-0.872, 0.8, 0.75],
      [-0.806, 0.777],
    ],
    castIron
  )
  f.lathe(
    [
      [-0.405, 0.65],
      [-0.33, 0.47],
      [-0.29, 0.251],
      [-0.264, 0.003],
    ],
    bronze
  )
  // 鈕架与钟耳
  for (const s of sides) {
    f.pipe(
      [
        [s * 0.35, -0.345, 0, 0.085],
        [s * 0.29, -0.19, 0, 0.087],
        [s * 0.19, -0.136, 0, 0.085],
        [s * 0.095, -0.19, 0, 0.07],
        [s * 0.062, -0.298, 0, 0.062],
      ],
      patina,
      10,
      3,
      [0, 0, 1]
    )
    f.ell([s * 0.295, -0.217, -0.075], [0.042, 0.04, 0.022], gold, 8, 5)
  }
  f.pipe(
    [
      [0, -0.34, -0.193, 0.058],
      [0, -0.125, -0.184, 0.058],
      [0, -0.01, -0.135, 0.055],
      [0, 0.04, 0, 0.057],
      [0, -0.01, 0.135, 0.055],
      [0, -0.125, 0.184, 0.06],
      [0, -0.34, 0.193, 0.061],
    ],
    brass,
    10,
    3
  )
  const ringN = 12
  for (let j = 0; j < ringN; j++) {
    const a = ((j - 0.435) * TAU) / ringN,
      out: Vec = [sin(a), 0, cos(a)]
    // 纵向铸脊和乳钉不是纹理，轮廓会随观察角度和光向改变。
    const mark = (y: number, r: number, w: number, p: Pigment, scale = 1) => {
      const c: Vec = [sin(a) * r, y, cos(a) * r]
      f.ell(c, [w, w * scale, w], p, 8, 5)
    }
    const spine: Knot[] = []
    for (const [y, r, w] of [
      [-0.971, 0.808, 0.016],
      [-1.005, 0.82, 0.009],
      [-1.314, 0.866, 0.007],
      [-1.515, 0.899, 0.01],
      [-1.547, 0.912, 0.015],
    ])
      spine.push([sin(a) * r, y, cos(a) * r, w])
    f.pipe(spine, bronze, 6, 1, out)
    mark(-1.093, 0.839, 0.016, brass)
    mark(-1.416, 0.887, 0.017, brass)
    mark(-0.874, 0.792, 0.035, bronze)
    mark(-0.874, 0.814, 0.019, brass)
    mark(-0.523, 0.72, 0.016, brass)
  }
}

function bellCracks(f: Forge) {
  // 从钟口向上下分裂。内膛裂缝沿着内壁回转，截面处不能悬空。
  const rnd = randomSource(812270)
  const outer = [
    [-2.006, 0.957],
    [-1.982, 1.026],
    [-1.953, 1.033],
    [-1.904, 1.022],
    [-1.838, 0.976],
    [-1.75, 0.946],
    [-1.661, 0.915],
    [-1.628, 0.923],
    [-1.554, 0.91],
    [-1.504, 0.884],
    [-0.973, 0.804],
    [-0.947, 0.811],
    [-0.89, 0.801],
    [-0.781, 0.777],
    [-0.552, 0.73],
    [-0.442, 0.68],
    [-0.387, 0.606],
  ]
  const inner = [
    [-2.009, 0.947],
    [-1.973, 0.928],
    [-1.749, 0.839],
    [-1.263, 0.747],
    [-0.721, 0.638],
  ]
  const coal = dye(0xff6908, 0.037, 0.33, 1.861, 2),
    fire = dye(0xffb120, 0.02, 0.319, 3.064, 2)
  function mark(a: number, y: number, w: number, inside = false): Knot {
    const profile = inside ? inner : outer
    let j = 1
    while (j < profile.length - 1 && profile[j][0] < y) j++
    const [base, s] = profile[j - 1],
      [top, t] = profile[j]
    const r = mix(s, t, sat((y - base) / (top - base))) + (inside ? -0.006 : 0.005)
    return [sin(a) * r, y, cos(a) * r, w]
  }
  for (const [start, dir] of [
    [0.291, 1],
    [1.785, -1],
    [3.21, 1],
    [4.524, -1],
  ]) {
    const path: Knot[] = []
    let a = start
    const steps = 33
    for (let k = 0; k <= steps; k++) {
      const t = k / steps,
        y = mix(-2.006, -0.479, t)
      const variable = smooth(0, 0.061, t) * (1 - smooth(0.705, 1, t))
      if (k > 0) a += (rnd() - 0.497) * 0.104 * variable + 0.009 * dir * sin(t * TAU * 1.86)
      const w = (0.0042 + 0.0066 * rnd()) * (1 - 0.611 * t)
      path.push(mark(a, y, w))
      if (k % 6 === 3 && k < 28) {
        let b = a,
          dy = y
        const branch: Knot[] = [mark(a, y, 0.0058)]
        for (let j = 1; j <= 5; j++) {
          b += (0.015 + rnd() * 0.046) * dir
          dy += 0.071 * (rnd() - 0.195)
          branch.push(mark(b, dy, 0.0054 - j * 0.001))
        }
        f.pipe(branch, coal, 4)
      }
    }
    f.pipe(path, fire, 5)
    const scar: Knot[] = []
    for (let k = 0; k < 19; k++) {
      const t = k / 18,
        y = -2.009 + 0.861 * t
      scar.push(
        mark(start + dir * (0.023 * sin(t * TAU) + t * (rnd() - 0.433) * 0.159), y, 0.0076 * (1 - 0.937 * t), true)
      )
    }
    f.pipe(scar, coal, 5)
    for (const dir of sides) {
      const branch: Knot[] = [scar[4]]
      for (let j = 1; j <= 7; j++)
        branch.push(mark(start + dir * 0.037 * j, -1.824 + 0.027 * j + 0.067 * rnd(), 0.0041 - j * 0.00055, true))
      f.pipe(branch, coal, 4)
    }
  }
}

function hangingBell(mat: T.Material, cracked: boolean) {
  const bell = new T.Group()
  bell.name = 'AncientBell'
  build(bell, mat, 'CastBell', false, bellShell)
  if (cracked) build(bell, mat, 'Fissures', false, bellCracks)
  const clapper = build(bell, mat, 'Clapper', false, (f) => {
    f.pipe(
      [
        [0, 0, 0, 0.064],
        [0, -1.2, 0, 0.068],
        [0, -1.27, 0, 0.13],
        [0, -1.43, 0, 0.143],
        [0, -1.53, 0, 0.1],
        [0, -1.58, 0, 0.001],
      ],
      bronze,
      12
    )
    f.ring(-1.29, 0, 0, 0.121, 0.024, brass, 12)
  })
  clapper.position.y = cracked ? -0.493 : -0.4
  return { bell, clapper }
}

/** 城内可单独悬挂的无损铜钟。悬挂点是局部原点。 */
export function createBell(): T.Group {
  return hangingBell(beastMaterial().mat, false).bell
}

// 形体

// 头骨按从鼻到后枕的截面逐层塑形。每一截分别给出顶、底，
// 允许眶骨陡转而不会把口鼻一起带得上翘。
function muzzle(f: Forge, rings: number[][], p: Pigment, n = 20) {
  f.strip(rings.length, n, (i, _j, a) => {
    const [z, r, cap, base, tint = 1] = rings[i]
    f.pt(r * cos(a), mix(base, cap, 0.5 + 0.5 * sin(a)), z, p, tint * (0.838 + 0.162 * sin(a)))
  })
}
function lionFace(f: Forge) {
  const mask = dye(0x303748, 0.055, 0.64),
    brow = dye(0x47516a, 0.025, 0.7),
    navy = dye(0x22232d, 0.034, 0.695)
  const black = dye(0x140f14, 0.04, 0.41),
    lip = dye(0x3c242a, 0.04, 0.52),
    inner = dye(0x7a4340, 0.03, 0.61)
  const glow = dye(0xfb5f08, 0.03, 0.29, 1.76, 1),
    fire = dye(0xffb52d, 0.02, 0.24, 4.79, 1)
  const horn = dye(0xebae59, 0.448, 0.347),
    base = dye(0x604136, 0.58, 0.41)
  const lids: [number, number][] = []
  muzzle(
    f,
    [
      [-0.978, 0.023, -0.119, -0.167],
      [-0.934, 0.104, -0.053, -0.209],
      [-0.841, 0.149, 0.012, -0.218],
      [-0.748, 0.185, 0.077, -0.225],
      [-0.683, 0.204, 0.184, -0.236],
      [-0.61, 0.259, 0.314, -0.263],
      [-0.512, 0.377, 0.451, -0.307],
      [-0.401, 0.485, 0.532, -0.397],
      [-0.237, 0.583, 0.595, -0.476],
      [-0.013, 0.638, 0.645, -0.547],
      [0.206, 0.587, 0.59, -0.542],
      [0.39, 0.462, 0.484, -0.488],
      [0.54, 0.134, 0.316, -0.227],
    ],
    mask,
    32
  )
  // 咽部暗面只到软腭，下颌和舌根另随颌骨运动。
  f.ell([0, -0.356, -0.396], [0.296, 0.221, 0.174], gut, 20, 10)
  f.ell([0, -0.38, -0.423], [0.264, 0.218, 0.147], black, 18, 9)
  muzzle(
    f,
    [
      [-0.929, 0.023, -0.201, -0.265],
      [-0.907, 0.116, -0.203, -0.276],
      [-0.876, 0.193, -0.168, -0.266],
      [-0.791, 0.251, -0.139, -0.252],
      [-0.678, 0.293, -0.132, -0.24],
      [-0.533, 0.317, -0.154, -0.288],
      [-0.472, 0.271, -0.173, -0.358],
    ],
    gum
  )
  // 鼻梁和紧绷的皱褶。纵向纹路进入犀角底座。
  f.pipe(
    [
      [0, 0.292, -0.522, 0.091, 0.092],
      [0, 0.136, -0.614, 0.105, 0.086],
      [0, 0.046, -0.719, 0.132, 0.084],
      [0, -0.018, -0.82, 0.148, 0.075],
      [0, -0.082, -0.911, 0.125, 0.051],
    ],
    brow,
    15,
    3
  )
  for (let i = 0; i < 3; i++) {
    const y = 0.102 - 0.04 * i,
      z = -0.741 - 0.049 * i
    f.pipe(
      [
        [-0.137, y - 0.033, z + 0.047, 0.001],
        [-0.077, y, z + 0.012, 0.016],
        [0, y + 0.008, z - 0.016, 0.024],
        [0.068, y, z + 0.006, 0.021],
        [0.149, y - 0.036, z + 0.059, 0.001],
      ],
      i === 1 ? mask : brow,
      7,
      2
    )
  }
  for (const d of sides) {
    const s = (x: number) => x * d
    const k = (x: number, y: number, z: number, r: number, h = r, b = 1): Knot => [s(x), y, z, r, h, b]
    const line = (points: Knot[], p: Pigment, n = 8, steps = 2, flute = 0) =>
      f.pipe(points, p, n, steps, [0, 1, 0], flute)
    // 嘴角向上挑起，面侧有一段紧贴脸的短毛，犬齿后侧留出负形。
    line(
      [
        k(0.122, -0.097, -0.807, 0.033),
        k(0.213, -0.074, -0.737, 0.103, 0.092),
        k(0.323, -0.046, -0.617, 0.129, 0.104),
        k(0.469, 0.018, -0.467, 0.134, 0.132),
        k(0.539, 0.056, -0.289, 0.089, 0.096),
      ],
      mask,
      13,
      3
    )
    line(
      [
        k(0.212, -0.152, -0.796, 0.023),
        k(0.305, -0.117, -0.689, 0.039, 0.053),
        k(0.409, -0.119, -0.564, 0.101, 0.09),
        k(0.524, -0.071, -0.394, 0.147, 0.117),
        k(0.617, -0.028, -0.2, 0.043, 0.067),
      ],
      brow,
      10,
      3
    )
    line(
      [
        k(0.024, -0.228, -0.939, 0.009),
        k(0.116, -0.245, -0.913, 0.016),
        k(0.206, -0.224, -0.854, 0.024),
        k(0.265, -0.186, -0.747, 0.023),
        k(0.303, -0.177, -0.646, 0.023),
        k(0.335, -0.207, -0.548, 0.025),
        k(0.344, -0.328, -0.478, 0.024),
        k(0.309, -0.468, -0.437, 0.057),
        k(0.248, -0.541, -0.413, 0.009),
      ],
      black,
      8,
      3
    )
    line(
      [
        k(0.181, -0.244, -0.866, 0.006),
        k(0.253, -0.21, -0.777, 0.011),
        k(0.29, -0.203, -0.673, 0.017),
        k(0.314, -0.227, -0.544, 0.028),
        k(0.309, -0.346, -0.487, 0.037),
        k(0.286, -0.44, -0.469, 0.041),
        k(0.254, -0.501, -0.423, 0.015),
      ],
      lip,
      7,
      2
    )
    line(
      [
        k(0.004, -0.191, -0.934, 0.038, 0.044),
        k(0.076, -0.184, -0.925, 0.066, 0.065),
        k(0.161, -0.148, -0.882, 0.078, 0.082),
        k(0.253, -0.107, -0.786, 0.061, 0.066),
        k(0.341, -0.046, -0.69, 0.039, 0.031),
        k(0.403, -0.012, -0.63, 0.001),
      ],
      tuft,
      14,
      4,
      0.049
    )
    for (let i = 0; i < 4; i++) {
      const dz = i * 0.026
      line(
        [
          k(0.096 + i * 0.014, -0.189 + i * 0.011, -0.95 + dz, 0.014),
          k(0.168 + i * 0.026, -0.187 + i * 0.019, -0.939 + dz, 0.033, 0.024),
          k(0.25 + i * 0.029, -0.142 + i * 0.025, -0.853 + dz, 0.027, 0.019),
          k(0.324 + i * 0.031, -0.136 + i * 0.033, -0.776 + dz, 0.014),
          k(0.388 + i * 0.033, -0.107 + i * 0.028, -0.733 + dz, 0.001),
        ],
        i % 2 ? fur : pearl,
        6,
        2
      )
    }
    // 暗眼窝、橘金角膜、亮瞳。三者贴着同一条上眼睑，不会悬在脸外。
    line(
      [
        k(0.112, 0.052, -0.691, 0.011),
        k(0.175, 0.076, -0.665, 0.054, 0.056),
        k(0.27, 0.09, -0.614, 0.077, 0.076),
        k(0.348, 0.126, -0.575, 0.077, 0.061),
        k(0.423, 0.184, -0.468, 0.063, 0.044),
        k(0.513, 0.309, -0.309, 0.004),
      ],
      navy,
      12,
      3
    )
    line(
      [
        k(0.114, 0.051, -0.716, 0.007),
        k(0.182, 0.07, -0.692, 0.043, 0.05),
        k(0.257, 0.093, -0.651, 0.061, 0.056),
        k(0.344, 0.133, -0.607, 0.046, 0.038),
        k(0.426, 0.196, -0.526, 0.001),
      ],
      black,
      10,
      3
    )
    const lid = (t: number, q: number): Vec => {
      const f = sin(PI * t) ** 0.91
      return [
        d * (0.149 + 0.215 * t),
        0.058 + 0.026 * t + 0.068 * t * t + q * f * (q > 0 ? 0.034 : 0.038),
        -0.755 + 0.121 * t * t + 0.014 * q * q * f - 0.009 * f,
      ]
    }
    const corners = f.pos.length
    f.strip(
      19,
      9,
      (i, j) => {
        const u = i / 18,
          v = (j - 4) / 4
        const r = ((u - 0.475) * 2.86) ** 2 + (v * 0.82) ** 2
        f.pt(...lid(u, v), r < 0.082 ? white : r < 0.255 ? fire : glow, 0.273 + 0.727 * Math.exp(-r * 0.99))
      },
      false,
      d < 0
    )
    for (const v of sides) {
      const line: Knot[] = []
      for (let i = 0; i <= 12; i++)
        line.push([...lid(i / 12, v), 0.004 + sin((PI * i) / 12) * (v > 0 ? 0.008 : 0.002)])
      f.pipe(line, black, 6, 1, [0, 1, 0])
    }
    lids.push([corners, f.pos.length])
    line(
      [
        k(0.138, 0.019, -0.701, 0.011),
        k(0.201, 0.013, -0.659, 0.026, 0.035),
        k(0.289, 0.018, -0.616, 0.033, 0.048),
        k(0.394, 0.088, -0.554, 0.056, 0.044),
        k(0.509, 0.127, -0.429, 0.024),
        k(0.583, 0.142, -0.382, 0.001),
      ],
      mask,
      8,
      3
    )
    line(
      [
        k(0.148, 0.006, -0.687, 0.001),
        k(0.209, -0.013, -0.676, 0.012),
        k(0.295, -0.026, -0.631, 0.015),
        k(0.389, 0.004, -0.57, 0.007),
        k(0.457, 0.031, -0.506, 0.001),
      ],
      brow,
      6,
      2
    )
    line(
      [
        k(0.073, 0.105, -0.696, 0.011),
        k(0.126, 0.118, -0.675, 0.049, 0.081),
        k(0.224, 0.159, -0.663, 0.059, 0.078),
        k(0.318, 0.197, -0.599, 0.074, 0.081),
        k(0.411, 0.247, -0.508, 0.083, 0.077),
        k(0.526, 0.339, -0.306, 0.021),
      ],
      mask,
      11,
      3
    )
    line(
      [
        k(0.094, 0.102, -0.75, 0.005),
        k(0.174, 0.129, -0.729, 0.016, 0.021),
        k(0.257, 0.156, -0.684, 0.022),
        k(0.377, 0.218, -0.584, 0.018),
        k(0.477, 0.337, -0.457, 0.002),
      ],
      black,
      7,
      2
    )
    line(
      [
        k(0.087, 0.127, -0.741, 0.009),
        k(0.152, 0.157, -0.72, 0.046, 0.038),
        k(0.239, 0.198, -0.672, 0.065, 0.059),
        k(0.351, 0.278, -0.604, 0.059, 0.054),
        k(0.449, 0.34, -0.522, 0.034),
        k(0.527, 0.411, -0.479, 0.001),
      ],
      pearl,
      11,
      3,
      0.046
    )
    for (let i = 0; i < 4; i++) {
      line(
        [
          k(0.1 + i * 0.041, 0.136 + i * 0.031, -0.738 + i * 0.017, 0.006),
          k(0.163 + i * 0.051, 0.175 + i * 0.032, -0.733 + i * 0.028, 0.029),
          k(0.24 + i * 0.059, 0.225 + i * 0.034, -0.694 + i * 0.034, 0.032),
          k(0.289 + i * 0.072, 0.296 + i * 0.04, -0.669 + i * 0.042, 0.019),
          k(0.317 + i * 0.078, 0.392 + i * 0.046, -0.652 + i * 0.029, 0.001),
        ],
        i === 1 ? fur : tuft,
        6,
        3,
        0.054
      )
    }
    for (let i = 0; i < 2; i++) {
      line(
        [
          k(0.031 + i * 0.051, 0.137 + i * 0.061, -0.724 + i * 0.014, 0.004),
          k(0.058 + i * 0.062, 0.241 + i * 0.015, -0.689 + i * 0.026, 0.019),
          k(0.106 + i * 0.063, 0.302 + i * 0.017, -0.648 + i * 0.025, 0.021),
          k(0.171 + i * 0.068, 0.377, -0.583, 0.002),
        ],
        brow,
        6,
        3
      )
    }
    for (let i = 0; i < 3; i++)
      f.ell(
        [d * (0.063 + 0.029 * i), 0.191 + 0.061 * i, -0.713 + 0.04 * i],
        [0.013, 0.023, 0.011],
        i ? antique : horn,
        7,
        4,
        [0.03, 0, -d * 0.45]
      )
    // 外耳软骨折边、耳甲腔和耳后白毛。
    line(
      [
        k(0.399, 0.253, -0.148, 0.183, 0.134),
        k(0.531, 0.36, -0.145, 0.199, 0.134),
        k(0.679, 0.483, -0.128, 0.155, 0.109),
        k(0.759, 0.613, -0.12, 0.071, 0.053),
        k(0.815, 0.742, -0.073, 0.005),
      ],
      mask,
      12,
      3
    )
    line(
      [
        k(0.477, 0.299, -0.279, 0.044, 0.023),
        k(0.591, 0.378, -0.272, 0.122, 0.028),
        k(0.678, 0.487, -0.235, 0.092, 0.021),
        k(0.758, 0.599, -0.167, 0.042, 0.016),
        k(0.797, 0.706, -0.096, 0.001),
      ],
      inner,
      10,
      2
    )
    line(
      [
        k(0.509, 0.383, -0.27, 0.029),
        k(0.589, 0.445, -0.266, 0.059, 0.021),
        k(0.685, 0.534, -0.223, 0.036, 0.018),
        k(0.754, 0.626, -0.158, 0.001),
      ],
      lip,
      8,
      2
    )
    line(
      [
        k(0.474, 0.234, -0.278, 0.008),
        k(0.598, 0.254, -0.254, 0.044),
        k(0.724, 0.365, -0.213, 0.024),
        k(0.786, 0.559, -0.144, 0.004),
      ],
      navy,
      7,
      3
    )
    for (let i = 0; i < 3; i++)
      line(
        [
          k(0.436, 0.234 + i * 0.047, -0.329, 0.03),
          k(0.554, 0.294 + i * 0.046, -0.322, 0.044),
          k(0.616, 0.381 + i * 0.046, -0.302, 0.026),
          k(0.696, 0.424 + i * 0.067, -0.31, 0.001),
        ],
        i ? fur : pearl,
        6,
        3
      )
    // 犬牙带弧度、牙根较暗。切牙之间保留很小的缝隙。
    f.pipe(
      [
        k(0.186, -0.207, -0.842, 0.06, 0.067, 0.47),
        k(0.186, -0.263, -0.842, 0.051, 0.057, 0.79),
        k(0.183, -0.341, -0.831, 0.036, 0.043, 1),
        k(0.179, -0.412, -0.808, 0.02, 0.024, 1.13),
        k(0.168, -0.477, -0.762, 0.0006, 0.001, 1.17),
      ],
      tusk,
      12,
      3
    )
    for (let i = 0; i < 3; i++) {
      const x = 0.023 + i * 0.042,
        z = -0.908 + x * 0.202
      f.pipe(
        [
          k(x, -0.248, z, 0.024, 0.024, 0.6),
          k(x, -0.276, z, 0.023, 0.02, 0.92),
          k(x, -0.303 + 0.009 * sin(i * 1.55), z + 0.012, 0.009, 0.01, 1.13),
        ],
        tusk,
        8,
        2
      )
      const u = 0.243 + 0.022 * i,
        v = -0.738 + 0.064 * i
      f.pipe(
        [
          k(u, -0.211, v, 0.029, 0.038, 0.57),
          k(u, -0.243, v, 0.021, 0.031, 0.92),
          k(u - 0.012, -0.294 + i * 0.009, v + 0.012, 0.002, 0.003, 1.16),
        ],
        tusk,
        7,
        2
      )
    }
    // 触须分开走向，保持口鼻中间的轮廓清晰。
    for (let i = 0; i < 6; i++) {
      const u = sin(i * 19.723 + 1.22) * 0.071
      const x = 0.128 + 0.046 * (i % 3),
        y = -0.194 + 0.025 * Math.floor(i / 3),
        z = -0.974 + 0.024 * (i % 3)
      f.ell([s(x), y, z], [0.006, 0.006, 0.006], under, 6, 4)
      f.pipe(
        [
          k(x, y, z, 0.003),
          k(0.291, -0.147 + 0.013 * i + u * 0.344, -0.912 + u, 0.0037),
          k(0.431, -0.154 + 0.027 * i + u * 0.31, -0.82 + i * 0.017, 0.003),
          k(0.638, -0.165 + 0.041 * i - u * 0.6, -0.759 + i * 0.027, 0.002),
          k(0.864 + u - 0.026 * i, -0.082 + 0.061 * i + u, -0.743 + i * 0.055, 0.0005),
        ],
        i % 2 ? tuft : pearl,
        4,
        3
      )
    }
  }
  // 圆钝鼻翼、上翘的鼻孔和鼻下沟。
  muzzle(
    f,
    [
      [-1.029, 0.0001, -0.148, -0.149],
      [-1.026, 0.017, -0.134, -0.176],
      [-1.022, 0.073, -0.093, -0.189],
      [-1.003, 0.129, -0.059, -0.181],
      [-0.978, 0.154, -0.037, -0.159],
      [-0.947, 0.161, -0.031, -0.142],
      [-0.908, 0.138, -0.048, -0.143],
      [-0.873, 0.088, -0.078, -0.152],
    ],
    nose,
    24
  )
  for (const d of sides) {
    f.pipe(
      [
        [d * 0.021, -0.155, -1.019, 0.004],
        [d * 0.039, -0.118, -1.021, 0.017],
        [d * 0.076, -0.092, -1.012, 0.022],
        [d * 0.114, -0.098, -0.997, 0.017],
        [d * 0.129, -0.133, -0.978, 0.007],
      ],
      dye(0x050408),
      8,
      2,
      [0, 1, 0]
    )
    f.pipe(
      [
        [d * 0.036, -0.113, -1.016, 0.002],
        [d * 0.072, -0.082, -1.009, 0.008],
        [d * 0.109, -0.079, -0.996, 0.01],
        [d * 0.147, -0.091, -0.975, 0.002],
      ],
      brow,
      6,
      2,
      [0, 1, 0]
    )
    f.pipe(
      [
        [d * 0.008, -0.157, -1.026, 0.009],
        [d * 0.009, -0.199, -0.999, 0.009],
        [d * 0.063, -0.228, -0.96, 0.016],
        [d * 0.103, -0.249, -0.928, 0.005],
      ],
      black,
      6,
      2
    )
  }
  // 独角由暗铜根托、错金瓣片和磨亮的金质角尖组成。
  const path: Knot[] = [
    [0, 0.335, -0.39, 0.177, 0.178, 0.55],
    [0, 0.491, -0.523, 0.162, 0.149, 0.8],
    [0, 0.673, -0.62, 0.124, 0.115, 0.928],
    [0, 0.858, -0.712, 0.096, 0.093, 1],
    [0, 1.035, -0.75, 0.068, 0.067, 1.11],
    [0, 1.24, -0.744, 0.039, 0.039, 1.28],
    [0, 1.438, -0.679, 0.001, 0.001, 1.57],
  ]
  f.pipe(path, horn, 20, 4, [1, 0, 0], 0.024)
  for (let i = 1; i <= 5; i++) {
    const [, y, z, r] = path[i],
      phi = [0, 0.632, 0.47, 0.278, 0.072, -0.137][i]
    const hoop: Knot[] = []
    for (let j = 0; j <= 24; j++) {
      const a = (TAU * j) / 24,
        offset = (i <= 3 ? 0.018 : 0.009) * cos(a * 5 + i * 0.52)
      const rad = r + offset * 0.23
      hoop.push([
        rad * cos(a),
        y + rad * sin(a) * sin(phi) + offset,
        z + rad * sin(a) * cos(phi) - offset * 0.45,
        i === 1 ? 0.017 : i === 2 ? 0.009 : 0.005,
      ])
    }
    f.pipe(hoop, i < 3 ? base : antique, 5, 1, [0, 1, 0])
  }
  for (let j = 0; j < 8; j++) {
    const a = (TAU * j) / 8,
      wire: Knot[] = []
    for (const [t, delta] of [
      [0, 0],
      [0.22, -0.274],
      [0.51, -0.221],
      [0.76, -0.09],
      [1, 0],
      [0.76, 0.09],
      [0.51, 0.221],
      [0.22, 0.274],
      [0, 0],
    ]) {
      const h = a + delta,
        r = 0.171 - 0.066 * t
      wire.push([r * sin(h), 0.45 + 0.328 * t + r * cos(h) * 0.435, -0.518 - 0.168 * t + r * cos(h) * 0.89, 0.007])
    }
    f.pipe(wire, brass, 5, 2)
  }
  // 破甲特写时仅把角尖收低十厘米，保留眼、口和角根在画面中的位置。
  const tip = new Float32Array(f.pos.length)
  for (let i = 1; i < tip.length; i += 3) tip[i] = -0.103 * smooth(0.559, 1.384, f.pos[i])
  // 眼睑的变形沿眼裂收拢。解缚时眉弓放平，嘴角回落，主动收起上犬齿。
  const shut = new Float32Array(f.pos.length),
    calm = new Float32Array(f.pos.length)
  for (const [first, last] of lids) {
    for (let i = first; i < last; i += 3) {
      const u = sat((abs(f.pos[i]) - 0.149) / 0.215)
      shut[i + 1] = (0.058 + 0.026 * u + 0.068 * u * u - f.pos[i + 1]) * 0.983
      shut[i + 2] = 0.006
    }
  }
  for (let i = 0; i < f.pos.length; i += 3) {
    const x = abs(f.pos[i]),
      y = f.pos[i + 1],
      z = f.pos[i + 2]
    const top = smooth(-0.094, 0.076, y) * (1 - smooth(0.26, 0.512, y)) * smooth(-0.397, -0.591, z)
    calm[i + 1] += top * (0.055 - 0.183 * (x - 0.1))
    const snout = smooth(-0.562, -0.824, z) * smooth(-0.04, -0.219, y)
    const fang = smooth(-0.287, -0.457, y) * smooth(-0.614, -0.782, z)
    calm[i + 1] += fang * 0.147 - 0.021 * snout
    calm[i + 2] += fang * 0.012
  }
  f.tension = [tip, shut, calm]
}
function lionJaw(f: Forge) {
  const black = dye(0x1d151e, 0.03, 0.52),
    rose = dye(0xba6768, 0.04, 0.412),
    enamel = dye(0xf3d7b6, 0.04, 0.47)
  muzzle(
    f,
    [
      [-0.598, 0.037, -0.097, -0.163],
      [-0.575, 0.166, -0.072, -0.192],
      [-0.524, 0.214, -0.05, -0.219],
      [-0.458, 0.245, -0.027, -0.232],
      [-0.319, 0.277, -0.002, -0.249],
      [-0.145, 0.298, 0.041, -0.223],
      [0.075, 0.275, 0.078, -0.13],
      [0.22, 0.132, 0.076, -0.027],
    ],
    pearl
  )
  muzzle(
    f,
    [
      [-0.578, 0.064, -0.032, -0.111],
      [-0.55, 0.166, -0.013, -0.115],
      [-0.499, 0.219, -0.011, -0.126],
      [-0.338, 0.255, 0.012, -0.121],
      [-0.206, 0.273, 0.049, -0.093],
      [-0.05, 0.237, 0.127, -0.09],
    ],
    gut
  )
  f.pipe(
    [
      [0, 0.025, -0.037, 0.155, 0.086],
      [0, 0.051, -0.129, 0.188, 0.071],
      [0, 0.08, -0.229, 0.171, 0.074],
      [0, 0.077, -0.347, 0.151, 0.063],
      [0, 0.047, -0.423, 0.124, 0.043],
      [0, 0.011, -0.467, 0.057, 0.024],
      [0, -0.004, -0.473, 0.001, 0.001],
    ],
    tongue,
    16,
    3
  )
  for (const d of sides) {
    f.pipe(
      [
        [d * 0.089, 0.098, -0.137, 0.053, 0.022],
        [d * 0.077, 0.114, -0.241, 0.081, 0.041],
        [d * 0.073, 0.103, -0.331, 0.071, 0.042],
        [d * 0.059, 0.069, -0.415, 0.055, 0.034],
        [d * 0.031, 0.021, -0.462, 0.023, 0.014],
      ],
      rose,
      9,
      2
    )
    f.pipe(
      [
        [d * 0.021, -0.043, -0.556, 0.024],
        [d * 0.157, -0.046, -0.536, 0.033],
        [d * 0.211, -0.02, -0.466, 0.032],
        [d * 0.238, -0.002, -0.369, 0.031],
        [d * 0.266, 0.014, -0.225, 0.035],
        [d * 0.256, 0.104, -0.114, 0.051],
        [d * 0.255, 0.163, -0.031, 0.042],
      ],
      gum,
      8,
      3
    )
    f.pipe(
      [
        [0, -0.093, -0.591, 0.021],
        [d * 0.132, -0.102, -0.579, 0.021],
        [d * 0.208, -0.094, -0.532, 0.027],
        [d * 0.266, -0.081, -0.395, 0.028],
        [d * 0.302, -0.031, -0.236, 0.033],
        [d * 0.289, 0.089, -0.112, 0.019],
        [d * 0.284, 0.163, -0.044, 0.002],
      ],
      black,
      9,
      3
    )
    f.pipe(
      [
        [d * 0.179, -0.047, -0.519, 0.036],
        [d * 0.187, 0.011, -0.523, 0.031],
        [d * 0.18, 0.066, -0.521, 0.017],
        [d * 0.166, 0.114, -0.502, 0.001],
      ],
      tusk,
      10,
      3
    )
    for (let i = 0; i < 3; i++) {
      const x = 0.021 + i * 0.042,
        z = -0.557 + x * 0.117
      f.pipe(
        [
          [d * x, -0.057, z, 0.024],
          [d * x, -0.024, z, 0.023],
          [d * x, 0.001, z, 0.012],
        ],
        enamel,
        7,
        2
      )
      const u = 0.219 + 0.013 * i,
        v = -0.43 + 0.07 * i
      f.pipe(
        [
          [d * u, -0.023, v, 0.028],
          [d * u, 0.007, v, 0.026],
          [d * (u - 0.008), 0.05 + i * 0.014, v + 0.008, 0.002],
        ],
        enamel,
        7,
        2
      )
    }
    for (let i = 0; i < 3; i++) {
      const x = d * (0.051 + i * 0.047)
      f.pipe(
        [
          [x, -0.136, -0.552, 0.039],
          [x * 1.299, -0.192, -0.524, 0.06],
          [x * 1.345, -0.237, -0.473, 0.041],
          [x * 1.14, -0.309, -0.449 + i * 0.029, 0.001],
        ],
        i ? pearl : fur,
        6,
        2,
        [1, 0, 0],
        0.044
      )
    }
  }
}

// 石狮以宽阔的云眉、额珠和圆整的凿面与守兽区分。
function stoneFace(f: Forge) {
  const coat = granite,
    light = jasper,
    shadowBase = slate
  // 颅骨向口鼻部渐收。上下颌分开，以便咆哮时露出舌面和犬齿。
  f.pipe(
    [
      [0, 0.11, 0.6, 0.16, 0.28],
      [0, 0.05, 0.4, 0.59, 0.59],
      [0, 0.025, 0.03, 0.68, 0.665],
      [0, 0.042, -0.287, 0.614, 0.586],
      [0, 0.076, -0.471, 0.441, 0.413],
      [0, 0.052, -0.64, 0.245, 0.231],
      [0, -0.061, -0.791, 0.172, 0.135],
    ],
    coat,
    22,
    2
  )
  f.ell([0, -0.316, -0.45], [0.362, 0.218, 0.268], gut, 16, 9)
  f.ell([0, -0.358, -0.542], [0.303, 0.207, 0.192], ink, 16, 9)
  f.ell([0, -0.253, -0.654], [0.345, 0.059, 0.262], gum, 16, 7)
  f.pipe(
    [
      [0, 0.205, -0.521, 0.142, 0.107],
      [0, 0.115, -0.642, 0.137, 0.139],
      [0, 0.038, -0.721, 0.162, 0.147],
      [0, -0.049, -0.837, 0.194, 0.134],
      [0, -0.131, -0.959, 0.132, 0.084],
    ],
    granite,
    15,
    2
  )
  for (let i = 0; i < 2; i++) {
    f.pipe(
      [
        [-0.093, 0.093 - i * 0.033, -0.779 - i * 0.046, 0.003],
        [0, 0.083 - i * 0.032, -0.834 - i * 0.042, 0.013],
        [0.093, 0.093 - i * 0.033, -0.779 - i * 0.046, 0.003],
      ],
      coat,
      5,
      3
    )
  }
  for (const d of sides) {
    const s = (x: number) => x * d
    const corner = (x: number, y: number, z: number, r: number, h: number): Knot => [s(x), y, z, r, h]
    // 颧骨和吻垫的转折分开，避免脸部变成人形圆球。
    f.ell([s(0.426), -0.097, -0.357], [0.241, 0.207, 0.281], coat, 13, 8, [-0.16, s(0.16), s(0.12)])
    f.pipe(
      [
        corner(0.115, -0.145, -0.836, 0.075, 0.084),
        corner(0.268, -0.155, -0.723, 0.136, 0.125),
        corner(0.443, -0.117, -0.56, 0.156, 0.142),
        corner(0.584, 0.005, -0.386, 0.071, 0.063),
      ],
      slate,
      13,
      2,
      [0, 1, 0]
    )
    f.pipe(
      [
        corner(0.008, -0.194, -0.935, 0.061, 0.062),
        corner(0.102, -0.185, -0.924, 0.091, 0.078),
        corner(0.223, -0.174, -0.862, 0.093, 0.104),
        corner(0.334, -0.141, -0.75, 0.069, 0.079),
        corner(0.472, -0.117, -0.612, 0.037, 0.062),
        corner(0.556, -0.08, -0.488, 0.004, 0.004),
      ],
      light,
      14,
      3,
      [0, 1, 0],
      0.036
    )
    f.pipe(
      [
        corner(0.018, -0.269, -0.914, 0.013, 0.01),
        corner(0.104, -0.278, -0.96, 0.013, 0.013),
        corner(0.254, -0.269, -0.885, 0.011, 0.012),
        corner(0.333, -0.212, -0.775, 0.012, 0.008),
        corner(0.445, -0.189, -0.579, 0.018, 0.023),
      ],
      ink,
      6,
      2
    )
    const q: Vec = [0.12, -s(0.425), s(0.366)]
    f.pipe(
      [
        corner(0.109, 0.093, -0.648, 0.013, 0.009),
        corner(0.181, 0.098, -0.624, 0.081, 0.048),
        corner(0.288, 0.12, -0.588, 0.103, 0.068),
        corner(0.43, 0.173, -0.525, 0.078, 0.052),
        corner(0.589, 0.249, -0.426, 0.002, 0.003),
      ],
      ink,
      12,
      3,
      [0, 1, 0]
    )
    f.pipe(
      [
        corner(0.145, 0.081, -0.645, 0.001, 0.001),
        corner(0.218, 0.089, -0.651, 0.034, 0.033),
        corner(0.296, 0.114, -0.625, 0.06, 0.044),
        corner(0.379, 0.149, -0.594, 0.041, 0.034),
        corner(0.503, 0.223, -0.52, 0.001, 0.001),
      ],
      cord,
      11,
      3,
      [0, 1, 0]
    )
    f.ell([s(0.286), 0.111, -0.656], [0.056, 0.059, 0.027], amber, 11, 7, q)
    f.ell([s(0.285), 0.112, -0.681], [0.018, 0.025, 0.01], cord, 9, 6, [0.058, -s(0.19), 0])
    f.ell([s(0.273), 0.132, -0.691], [0.013, 0.013, 0.009], white, 7, 5)
    // 倒八字上眼睑、犀利的白眉和细长眼角。
    f.pipe(
      [
        corner(0.11, 0.116, -0.654, 0.018, 0.013),
        corner(0.208, 0.149, -0.628, 0.05, 0.034),
        corner(0.354, 0.19, -0.57, 0.061, 0.048),
        corner(0.52, 0.255, -0.443, 0.057, 0.044),
        corner(0.619, 0.334, -0.337, 0, 0),
      ],
      shadowBase,
      8,
      2,
      [0, 1, 0]
    )
    f.pipe(
      [
        corner(0.142, 0.065, -0.612, 0.006, 0.006),
        corner(0.229, 0.035, -0.604, 0.022, 0.022),
        corner(0.351, 0.044, -0.561, 0.033, 0.025),
        corner(0.541, 0.132, -0.482, 0.009, 0.011),
        corner(0.635, 0.146, -0.425, 0.001, 0.001),
      ],
      slate,
      7,
      2,
      [0, 1, 0]
    )
    f.pipe(
      [
        corner(0.059, 0.113, -0.722, 0.002, 0.002),
        corner(0.121, 0.152, -0.692, 0.035, 0.041),
        corner(0.254, 0.216, -0.641, 0.062, 0.055),
        corner(0.372, 0.263, -0.579, 0.068, 0.051),
        corner(0.457, 0.34, -0.547, 0.044, 0.031),
        corner(0.559, 0.381, -0.533, 0.001, 0.001),
      ],
      light,
      11,
      3,
      [0, 1, 0],
      0.081
    )
    f.pipe(
      [
        corner(0.105, 0.138, -0.711, 0.002, 0.002),
        corner(0.164, 0.161, -0.705, 0.019, 0.027),
        corner(0.329, 0.223, -0.645, 0.027, 0.025),
        corner(0.46, 0.317, -0.576, 0.016, 0.014),
        corner(0.493, 0.414, -0.498, 0.001, 0.001),
      ],
      granite,
      8,
      3,
      [0, 1, 0]
    )
    f.pipe(
      [
        corner(0.127, 0.183, -0.685, 0.002, 0.002),
        corner(0.199, 0.248, -0.653, 0.033, 0.017),
        corner(0.263, 0.313, -0.597, 0.017, 0.021),
        corner(0.292, 0.396, -0.564, 0.001, 0.001),
      ],
      light,
      7,
      2,
      [0, 1, 0]
    )
    f.pipe(
      [
        corner(0.266, 0.235, -0.615, 0.055, 0.03),
        corner(0.361, 0.257, -0.577, 0.045, 0.025),
        corner(0.488, 0.314, -0.55, 0.029, 0.032),
        corner(0.568, 0.406, -0.487, 0, 0),
      ],
      granite,
      7,
      2,
      [0, 1, 0]
    )
    f.pipe(
      [
        corner(0.014, 0.147, -0.712, 0.004, 0.004),
        corner(0.076, 0.227, -0.681, 0.018, 0.023),
        corner(0.127, 0.329, -0.616, 0.014, 0.017),
        corner(0.242, 0.426, -0.54, 0.001, 0.001),
      ],
      slate,
      6,
      2,
      [1, 0, 0]
    )
    f.pipe(
      [
        corner(0.019, 0.219, -0.684, 0.003, 0.003),
        corner(0.024, 0.302, -0.652, 0.012, 0.014),
        corner(0.111, 0.407, -0.586, 0.004, 0.004),
      ],
      slate,
      6,
      2,
      [1, 0, 0]
    )
    // 鼻翼旁的双卷髭须是实体凿纹，朝两颊收紧。
    for (let l = 0; l < 2; l++) {
      const y = l * 0.076,
        z = l * 0.048
      f.pipe(
        [
          corner(0.209, -0.142 - y, -0.851 + z, 0.016, 0.017),
          corner(0.341, -0.142 - y, -0.795 + z, 0.064, 0.046),
          corner(0.488, -0.125 - y, -0.677 + z, 0.072, 0.041),
          corner(0.538, -0.055 - y, -0.601 + z, 0.054, 0.049),
          corner(0.494, -0.019 - y, -0.628 + z, 0.023, 0.03),
          corner(0.463, -0.064 - y, -0.66 + z, 0.002, 0.002),
        ],
        l ? granite : jasper,
        8,
        2,
        [0, 1, 0]
      )
    }
    // 耳廓
    f.pipe(
      [
        corner(0.417, 0.245, -0.148, 0.205, 0.148),
        corner(0.565, 0.339, -0.118, 0.21, 0.135),
        corner(0.718, 0.443, -0.105, 0.148, 0.093),
        corner(0.826, 0.612, -0.096, 0.013, 0.01),
      ],
      coat,
      10,
      2,
      [0, 1, 0]
    )
    f.pipe(
      [
        corner(0.527, 0.286, -0.26, 0.075, 0.026),
        corner(0.66, 0.378, -0.224, 0.102, 0.026),
        corner(0.735, 0.473, -0.196, 0.054, 0.015),
        corner(0.805, 0.582, -0.134, 0, 0),
      ],
      slate,
      7,
      2,
      [0, 1, 0]
    )
    f.pipe(
      [
        corner(0.466, 0.233, -0.239, 0.036, 0.035),
        corner(0.601, 0.246, -0.226, 0.059, 0.052),
        corner(0.786, 0.342, -0.172, 0.001, 0.001),
      ],
      light,
      7,
      2,
      [0, 1, 0]
    )
    // 上犬齿与臼齿
    f.pipe(
      [
        corner(0.245, -0.238, -0.818, 0.062, 0.065),
        corner(0.246, -0.316, -0.824, 0.054, 0.057),
        corner(0.227, -0.415, -0.808, 0.033, 0.041),
        corner(0.21, -0.514, -0.767, 0.001, 0.001),
      ],
      jasper,
      10,
      2
    )
    f.pipe(
      [
        corner(0.326, -0.234, -0.697, 0.036, 0.048),
        corner(0.299, -0.296, -0.704, 0.029, 0.034),
        corner(0.285, -0.359, -0.681, 0.001, 0.001),
      ],
      granite,
      8,
      2
    )
    f.pipe(
      [
        corner(0.126, -0.284, -0.908, 0.008, 0.01),
        corner(0.241, -0.258, -0.856, 0.024, 0.016),
        corner(0.344, -0.238, -0.736, 0.033, 0.029),
        corner(0.391, -0.255, -0.62, 0.046, 0.04),
        corner(0.315, -0.39, -0.55, 0.069, 0.057),
        corner(0.255, -0.49, -0.543, 0.012, 0.02),
      ],
      slate,
      8,
      2
    )
    f.pipe(
      [
        corner(0.251, -0.27, -0.873, 0.008, 0.008),
        corner(0.341, -0.216, -0.793, 0.019, 0.017),
        corner(0.406, -0.23, -0.66, 0.021, 0.022),
        corner(0.393, -0.298, -0.583, 0.023, 0.017),
        corner(0.349, -0.416, -0.558, 0.003, 0.001),
      ],
      ink,
      7,
      2
    )
    for (let i = 0; i < 3; i++) {
      const x = 0.037 + i * 0.064
      f.pipe(
        [
          [s(x), -0.241, -0.889 + x * 0.12, 0.04],
          [s(x), -0.302, -0.898 + x * 0.12, 0.033],
          [s(x * 0.986), -0.354 + 0.014 * sin(i * 1.3), -0.871 + x * 0.12, 0.004],
        ],
        jasper,
        7
      )
    }
  }
  f.pipe(
    [
      [0, -0.129, -0.796, 0.168, 0.126],
      [0, -0.11, -0.881, 0.223, 0.13],
      [0, -0.113, -0.963, 0.214, 0.104],
      [0, -0.135, -1.029, 0.134, 0.081],
      [0, -0.15, -1.047, 0.064, 0.048],
    ],
    nose,
    13,
    2
  )
  f.ell([0, -0.165, -1.009], [0.097, 0.064, 0.046], nose, 12, 7)
  f.pipe(
    [
      [0, -0.171, -1.06, 0.005],
      [0, -0.209, -1.036, 0.006],
      [0, -0.271, -0.965, 0.005],
    ],
    ink,
    5
  )
  for (const s of sides) {
    f.ell([s * 0.106, -0.111, -1.032], [0.052, 0.029, 0.016], dye(0x09070a), 12, 6, [0, -s * 0.31, s * 0.331])
    f.pipe(
      [
        [s * 0.045, -0.117, -1.043, 0.002],
        [s * 0.082, -0.083, -1.04, 0.008],
        [s * 0.122, -0.075, -1.028, 0.01],
        [s * 0.162, -0.087, -0.995, 0.005],
      ],
      slate,
      6,
      2
    )
  }
  f.ell([0, 0.362, -0.485], [0.12, 0.135, 0.065], bronze, 10, 7)
  f.ell([0, 0.355, -0.547], [0.05, 0.07, 0.029], amber, 10, 7)
}
function stoneJaw(f: Forge) {
  f.pipe(
    [
      [0, -0.01, 0.111, 0.17, 0.093],
      [0, -0.063, -0.021, 0.319, 0.139],
      [0, -0.108, -0.248, 0.339, 0.149],
      [0, -0.136, -0.427, 0.248, 0.113],
      [0, -0.129, -0.54, 0.118, 0.083],
    ],
    granite,
    14,
    2
  )
  f.ell([0, 0.002, -0.268], [0.296, 0.066, 0.252], gut, 13, 7)
  f.ell([0, 0.033, -0.311], [0.194, 0.046, 0.185], tongue, 12, 6)
  f.pipe(
    [
      [0, 0.078, -0.181, 0.008],
      [0, 0.081, -0.309, 0.009],
      [0, 0.06, -0.461, 0.004],
    ],
    gum,
    4
  )
  for (const d of sides) {
    f.pipe(
      [
        [0.189 * d, -0.035, -0.41, 0.048],
        [0.203 * d, 0.018, -0.43, 0.04],
        [0.196 * d, 0.114, -0.442, 0.001],
      ],
      jasper,
      9,
      2
    )
    for (let i = 0; i < 3; i++)
      f.pipe(
        [
          [d * (0.028 + i * 0.051), -0.066, -0.511, 0.031],
          [d * (0.026 + i * 0.051), -0.024, -0.517, 0.022],
          [d * (0.024 + i * 0.051), -0.004, -0.518, 0.005],
        ],
        jasper,
        6
      )
    f.pipe(
      [
        [d * 0.092, -0.044, -0.482, 0.027, 0.038],
        [d * 0.195, -0.027, -0.432, 0.044, 0.04],
        [d * 0.268, -0.014, -0.323, 0.048, 0.042],
        [d * 0.299, 0.026, -0.207, 0.056, 0.072],
        [d * 0.304, 0.081, -0.125, 0.06, 0.057],
        [d * 0.294, 0.137, -0.044, 0.025, 0.046],
      ],
      slate,
      8,
      2
    )
    f.pipe(
      [
        [0, -0.062, -0.544, 0.018],
        [d * 0.154, -0.078, -0.501, 0.024],
        [d * 0.214, -0.084, -0.448, 0.024],
        [d * 0.291, -0.065, -0.32, 0.022],
        [d * 0.338, -0.007, -0.189, 0.029],
        [d * 0.347, 0.089, -0.126, 0.002],
      ],
      nose,
      6,
      2
    )
    f.pipe(
      [
        [0.176 * d, -0.178, -0.391, 0.088, 0.061],
        [0.203 * d, -0.238, -0.326, 0.071, 0.064],
        [0.159 * d, -0.392, -0.325, 0, 0],
      ],
      granite,
      7,
      2
    )
  }
  f.pipe(
    [
      [0, -0.138, -0.46, 0.132, 0.101],
      [0, -0.248, -0.463, 0.117, 0.066],
      [0, -0.374, -0.431, 0.072, 0.045],
      [0, -0.449, -0.386, 0.001, 0.001],
    ],
    jasper,
    8,
    3,
    [1, 0, 0],
    0.07
  )
}

// 鬃尾

// 首尾、颊毛和腕部的毛簇共享一套梳理流程。实体毛束承担体积和阴影，
// 沿引导线展开的弧形毛片仅覆盖外层，毛尖和轮廓另有更细的分叉。
type Coat = 'Mane' | 'Tail' | 'Face' | 'Chin' | 'Ankle' | 'Ruff'
type Lock = { knots: Knot[]; axis: Vec; layers: number; tint: Pigment; tufts: number }
const coatGuides = new Map<Coat, Lock[]>()
function randomSource(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
function locksOf(kind: Coat) {
  const cachedLocks = coatGuides.get(kind)
  if (cachedLocks) return cachedLocks
  const locks: Lock[] = [],
    rnd = randomSource(93487)
  const add = (knots: Knot[], axis: Vec, layers = 3, tint = fur, tufts = 1) => {
    // 放松过急的曲率，防止曲面里弯处的法线被挤到一起。
    const pass = kind === 'Mane' || kind === 'Tail' ? 2 : 1
    for (let k = 0; k < pass; k++) {
      knots = knots.map((p, i): Knot => {
        if (i === 0 || i === knots.length - 1) return p
        const q: Knot = [...p]
        for (let a = 0; a < 3; a++) q[a] = 0.69 * p[a]! + 0.155 * (knots[i - 1][a]! + knots[i + 1][a]!)
        return q
      })
    }
    locks.push({ knots, axis, layers, tint, tufts })
  }
  if (kind === 'Mane') {
    for (let layer = 0; layer < 3; layer++) {
      const n = [15, 17, 20][layer]
      for (let i = 0; i < n; i++) {
        const a = ((i + 0.416 * layer + 0.37 * rnd()) * TAU) / n
        const dx = sin(a),
          dy = cos(a),
          hang = max(0, -dy),
          crest = max(0, dy),
          flank = abs(dx)
        const side = dx > 0 ? 1 : -1
        const depth = [0.084, -0.127, -0.382][layer] + rnd() * 0.072
        const nearShoulder = smooth(0.157, 0.413, hang) * smooth(0.584, 0.876, flank)
        const length = [1.463, 1.148, 0.891][layer] * (0.857 + rnd() * 0.362) * (1 - 0.573 * nearShoulder)
        const rad = [1.152, 1.032, 0.923][layer] * (0.896 + 0.216 * rnd())
        const width = [0.239, 0.176, 0.137][layer] * (0.92 + 0.246 * rnd())
        const phase = (rnd() - 0.5) * 2.59,
          phase2 = rnd() * TAU
        const flare = (rnd() - 0.311) * 0.342
        const twist = 0.047 + 0.076 * rnd()
        const knots: Knot[] = []
        for (let j = 0; j <= 9; j++) {
          const t = j / 9,
            tip = t ** 4.75
          const swell = sin(t * PI * 0.815)
          const root = 0.477 + 0.039 * layer
          const p =
            rad +
            (flank * 0.119 + crest * 0.072) * sin(0.233 + t * TAU + phase) +
            0.068 * sin(t * TAU * 1.54 + phase * 0.914)
          const r = mix(root, p, 1 - (1 - t) ** 3.27) + 0.074 * tip
          const h = side * twist * sin(TAU * t * 1.08 + phase2) * swell
          const x = dx * r + dy * h + flare * tip * side
          const y =
            dy * r -
            dx * h -
            0.098 -
            0.713 * hang ** 2 * t +
            flank * (0.061 * sin(t * TAU * 1.28 + phase) + 0.115 * t) +
            (0.186 + flare) * tip
          const z =
            depth +
            length * t -
            0.641 * length * hang ** 1.96 * t -
            0.161 * hang * sin(PI * t) -
            0.068 * sin(TAU * t + phase) * t -
            0.07 * tip * crest
          const w = width * (0.751 + 0.396 * sin(PI * t)) * (1 - t ** 1.764) ** 0.805
          knots.push([x, y, z, max(0.0001, w), w * 0.78, mix(0.318, 0.985, smooth(0.018, 0.67, t))])
        }
        const color = layer === 0 ? pearl : i % 3 ? fur : tuft
        add(knots, [dy, -dx, 0], layer === 0 ? 3 : 4, color, layer === 2 ? 2 : 1)
      }
    }
    // 额冠向后翻起，允许毛尖向侧面舒展，金角周围仍要留下头骨的暗部。
    for (const d of sides)
      for (let i = 0; i < 4; i++) {
        const x = d * (0.079 + i * 0.079),
          y = i * 0.039,
          b = 0.09 * rnd()
        add(
          [
            [x, 0.336, -0.419, 0.062],
            [x, 0.491, -0.478, 0.116],
            [x + d * 0.017, 0.664, -0.442, 0.124],
            [x + d * 0.074, 0.849 - y, -0.372, 0.131],
            [x + d * 0.211, 0.905 - y, -0.192, 0.113],
            [x + d * 0.237, 1 - y, 0.003, 0.079],
            [x + d * 0.22, 1.137 - y + b, 0.101, 0.042],
            [x + d * 0.139, 1.212 - y + b, 0.174, 0.001],
          ],
          [d, 0, 0],
          3,
          i % 2 ? fur : tuft
        )
      }
  }
  if (kind === 'Tail') {
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4,
        dx = sin(a),
        dy = cos(a)
      const b = 0.14 + 0.58 * rnd(),
        q = 0.136 * sin(i * 5.248)
      add(
        [
          [0.059 * dx, 0.019 * dy, -0.192, 0.096],
          [-0.056 + 0.13 * dx, 0.087 * dy, 0.157, 0.113],
          [-0.142 + 0.123 * dx, -0.213 + dy * 0.157, 0.443, 0.119],
          [-0.144 + 0.141 * dx, -0.337 + dy * 0.208, 0.772, 0.14],
          [-0.071 + 0.172 * dx, -0.374 + dy * 0.237, 1.069, 0.169],
          [0.069 + 0.22 * dx, -0.251 + dy * 0.351, 1.38, 0.183],
          [0.114 + dx * 0.298, -0.168 + dy * 0.469, 1.622 + b * 0.298, 0.181],
          [0.146 + dx * 0.317, -0.249 + dy * 0.515, 1.841 + b * 0.397, 0.138],
          [0.14 + dx * 0.301, -0.271 + dy * 0.599 + q, 1.972 + b * 0.651, 0.083],
          [0.162 + dx * 0.329, -0.178 + dy * 0.619 + q, 2.017 + b * 0.848, 0.053],
          [0.226 + dx * 0.348, -0.094 + dy * 0.694 + q * 1.46, 1.958 + b * 0.898, 0.001],
        ],
        [dy, -dx, 0],
        4,
        i % 3 === 0 ? pearl : fur,
        2
      )
    }
  }
  if (kind === 'Face')
    for (const d of sides) {
      // 颧骨两侧的短毛向颈侧放射。上层紧贴颞部，下层沿着嘴角出锋。
      for (let i = 0; i < 9; i++) {
        const b = i * 0.041,
          dy = -0.216 + b,
          u = rnd() * 0.119
        add(
          [
            [d * (0.254 + b * 0.375), dy * 0.674, -0.731 + b * 0.337, 0.031],
            [d * (0.363 + b * 0.281), dy * 0.811, -0.672 + b * 0.302, 0.068],
            [d * (0.486 + b * 0.132), dy, -0.564 + b * 0.151, 0.094],
            [d * 0.619, dy * 1.27 - 0.036, -0.497 + u, 0.087],
            [d * 0.731, dy * 1.428 + 0.005, -0.386 + u, 0.071],
            [d * 0.854, dy * 1.592 + 0.094, -0.289 + u, 0.05],
            [d * (0.988 - u), dy * 1.596 + 0.159, -0.221 - u, 0.023],
            [d * (1.074 - u), dy * 1.739 + 0.276, -0.147 - u, 0.001],
          ],
          [0, -d, 0],
          3,
          i % 3 === 1 ? tuft : fur,
          1
        )
      }
      for (let i = 0; i < 4; i++) {
        const b = i * 0.03
        add(
          [
            [d * (0.101 + b), 0.127 + b, -0.738 + b * 0.67, 0.016],
            [d * (0.173 + b), 0.172 + b, -0.741 + b * 0.51, 0.035],
            [d * (0.267 + b), 0.227 + b, -0.704 + 0.53 * b, 0.046],
            [d * (0.341 + b), 0.306 + b, -0.65 + b * 0.33, 0.035],
            [d * (0.419 + b), 0.363 + b, -0.592 + b * 0.192, 0.022],
            [d * (0.425 + b), 0.457 + b, -0.565, 0.001],
          ],
          [0, -d, 0],
          2,
          tuft
        )
      }
      for (let i = 0; i < 3; i++) {
        const b = 0.024 * i
        add(
          [
            [d * 0.07, -0.181 + b, -0.989, 0.023],
            [d * 0.127, -0.186 + b, -0.987, 0.036],
            [d * 0.212, -0.153 + b, -0.927, 0.039],
            [d * 0.284, -0.134 + b, -0.866, 0.025],
            [d * 0.362, -0.095 + b, -0.804, 0.009],
            [d * 0.404, -0.056 + b, -0.772, 0.001],
          ],
          [0, -d, 0],
          2,
          tuft
        )
      }
      for (let i = 0; i < 4; i++) {
        const b = i * 0.029
        add(
          [
            [d * 0.422, 0.222 + b, -0.292, 0.021],
            [d * 0.494, 0.26 + b, -0.327, 0.043],
            [d * 0.604, 0.352 + b, -0.307, 0.044],
            [d * 0.67, 0.464 + b, -0.272, 0.029],
            [d * 0.742, 0.502 + b, -0.244, 0.001],
          ],
          [0, -d, 0],
          2,
          fur
        )
      }
    }
  if (kind === 'Chin')
    for (let i = 0; i < 9; i++) {
      const x = (i - 4) * 0.049,
        h = abs(x),
        offset = (rnd() - 0.5) * 0.214
      add(
        [
          [x, -0.154, -0.528 + h * 0.606, 0.042],
          [x * 1.17, -0.221, -0.513 + h * 0.688, 0.069],
          [x * 1.145, -0.281, -0.561 + h * 0.755, 0.086],
          [x * 1.096, -0.348, -0.528 + h * 0.762, 0.083],
          [x * 1.094, -0.462 + offset, -0.511 + h * 0.849, 0.064],
          [x * 1.013, -0.581 + h * 0.658 + offset, -0.476 + h * 0.956, 0.037],
          [x * 0.876, -0.632 + h * 0.853 + offset, -0.442 + h * 0.947, 0.001],
        ],
        [-1, 0, 0],
        3,
        fur
      )
    }
  if (kind === 'Ankle')
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4,
        dx = sin(a),
        dz = cos(a),
        k = rnd() * 0.06
      add(
        [
          [dx * 0.102, 0.154, dz * 0.13, 0.042],
          [dx * 0.192, 0.085, dz * 0.199, 0.062],
          [dx * 0.228, -0.011, dz * 0.249, 0.073],
          [dx * 0.287, -0.086, dz * 0.298 - 0.046, 0.069],
          [dx * 0.305, -0.126, dz * 0.344 - 0.086, 0.047],
          [dx * 0.359, -0.154 - k, dz * 0.378 - 0.095, 0.001],
        ],
        [dz, 0, -dx],
        2,
        i % 2 ? pearl : fur,
        0
      )
    }
  if (kind === 'Ruff')
    for (const d of sides)
      for (let i = 0; i < 7; i++) {
        const z = 0.179 * i
        add(
          [
            [d * 0.383, 1.475 + z * 0.195, -0.383 + z, 0.041],
            [d * 0.5, 1.346 + z * 0.246, -0.325 + z, 0.087],
            [d * 0.514, 1.274 + z * 0.212, -0.203 + z, 0.131],
            [d * 0.491, 1.216 + z * 0.212, -0.099 + z, 0.073],
            [d * 0.47, 1.198 + z * 0.221, 0.089 + z, 0.035],
            [d * 0.438, 1.21 + z * 0.276, 0.187 + z, 0.001],
          ],
          [1, 0, 0],
          2,
          pearl,
          0
        )
      }
  if (kind === 'Ruff')
    for (let i = 0; i < 9; i++) {
      const dx = 0.119 * (i - 4),
        a = abs(dx),
        h = 0.127 * sin(i * 7.298)
      add(
        [
          [dx * 0.706, 2.596, -1.371, 0.083],
          [dx * 0.864, 2.317, -1.49, 0.141],
          [dx * 0.97, 2.082, -1.567, 0.132],
          [dx * 1.059, 1.834, -1.618 + a * 0.105, 0.143],
          [dx * 1.166, 1.589, -1.566 + a * 0.082, 0.113],
          [dx * 1.105, 1.377 + h, -1.526 + a * 0.264, 0.076],
          [dx * 0.976, 1.239 + h, -1.445 + a * 0.304, 0.001],
        ],
        [-1, 0, 0],
        2,
        i % 3 ? pearl : fur,
        0
      )
    }
  coatGuides.set(kind, locks)
  return locks
}
function sculptLocks(f: Forge, kind: Coat) {
  for (const { knots, axis, tint } of locksOf(kind)) {
    if (kind === 'Ruff' && knots.length === 6) continue
    const center = knots.map(([x, y, z, r, w, b], i): Knot => {
      const t = i / (knots.length - 1),
        s = 0.84 - 0.45 * smooth(0.598, 1, t)
      return [x, y, z, s * r, s * (w ?? r), b ?? 0.61 + 0.328 * t]
    })
    f.pipe(center, tint, 8, 2, axis, 0.029)
  }
}

// 同一张无缝纹理内逐根采样长短、偏转和发梢。透明边缘通过覆盖率测试写入深度，
// 不需要按发片逐一排序，也不会在战斗光效出现时形成透明黑边。
let fibreAtlas: T.DataTexture
function fibres() {
  if (fibreAtlas) return fibreAtlas
  const w = 256,
    h = 512,
    rnd = randomSource(562),
    map = new Uint8Array(w * h * 4)
  const alpha = new Float32Array(w * h),
    color = new Float32Array(w * h)
  for (let i = 0; i < 224; i++) {
    const at = (rnd() - 0.5) * 1.746
    const len = 0.687 + rnd() * 0.313 - 0.075 * abs(at),
      phase = rnd() * TAU,
      bias = (rnd() - 0.5) * 0.231
    const width = 0.531 + 0.782 * rnd(),
      light = 0.341 + rnd() * 0.757
    const wave = rnd() * 0.063,
      angle = rnd() * TAU
    for (let j = 0; j < h; j++) {
      const t = j / h
      if (t > len) break
      const bend =
        0.041 * sin(t * 5.811 + 4 * at) + 0.023 * sin(13 * t - 1.863 * at) + wave * sin(t * 6.181 + phase)
      const p = at * (1 - 0.129 * t) + bend + 0.089 * sin(t * 6.572 + angle) * t + bias * t
      const center = w * (0.5 + 0.5 * p),
        r = width * (1 - 0.667 * (t / len) ** 2.8)
      const taper = smooth(0, 0.089, len - t) * (0.86 + 0.14 * sin(t * 19.14 + phase)) * (1 - 0.147 * abs(at))
      const bright = light * (0.876 + 0.124 * sin(t * 12.11 + at * 19.6)) + 0.039 * (rnd() - 0.5)
      for (let k = Math.floor(center) - 2; k <= center + 2; k++) {
        if (k < 1 || k >= w - 1) continue
        const idx = j * w + k,
          coverage = sat(r + 0.48 - abs(k - center)) * taper
        alpha[idx] = alpha[idx] * (1 - coverage) + coverage
        color[idx] = color[idx] * (1 - coverage) + bright * coverage
      }
    }
  }
  for (let i = 0; i < alpha.length; i++) {
    const x = (i % w) / w,
      s = alpha[i] > 0.003 ? color[i] / alpha[i] : 0.8
    const glint = sat(s * (0.931 + 0.123 * cos(x * 97.55)))
    map[i * 4] = map[i * 4 + 1] = map[i * 4 + 2] = Math.round(255 * glint)
    map[i * 4 + 3] = Math.round(255 * sat(alpha[i] * smooth(0, 0.261, min(x, 1 - x)) * 1.19))
  }
  const tex = new T.DataTexture(map, w, h)
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.magFilter = T.LinearFilter
  tex.anisotropy = 4
  tex.generateMipmaps = true
  tex.needsUpdate = true
  fibreAtlas = tex
  return tex
}
function fibreMaterial(state: T.Vector4) {
  const mat = new T.MeshStandardMaterial({
    map: fibres(),
    vertexColors: true,
    roughness: 0.649,
    metalness: 0.012,
    side: T.DoubleSide,
    alphaTest: 0.228,
    alphaToCoverage: true,
  })
  const wind = new T.Vector2()
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.gust = { value: wind }
    shader.uniforms.hitState = { value: state }
    shader.vertexShader =
      'uniform vec2 gust;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      float fly=uv.y*uv.y*uv.y*gust.y;
      transformed.xy+=vec2(cos(position.z*2.92+gust.x),sin(position.x*4.921+gust.x))*fly*.025;
    `
      )
    shader.fragmentShader =
      'uniform vec4 hitState;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        float graz=1.-max(0.,dot(normal,normalize(vViewPosition)));
        outgoingLight+=diffuseColor.rgb*(.064+graz*graz*.252);
        outgoingLight+=(.262+diffuseColor.rgb)*vec3(.951,.601,.28)*hitState.x;
        #include <opaque_fragment>
      `
      )
  }
  mat.customProgramCacheKey = () => 'lion.finehair.1'
  return { mat, wind }
}
function hairGeometry(kind: Coat) {
  const id = 'hair/' + kind
  if (cached.has(id)) return cached.get(id)!
  const g = new T.BufferGeometry(),
    pos: number[] = [],
    color: number[] = [],
    uv: number[] = [],
    index: number[] = []
  const rnd = randomSource(88307)
  const up = new V(),
    side = new V(),
    tangent = new V(),
    p = new V(),
    tmp = new V(),
    dir = new V(),
    across = new V()
  for (const { knots, axis, layers, tint, tufts } of locksOf(kind)) {
    const n = Math.round((kind === 'Mane' || kind === 'Tail' ? 2.71 : 2.15) * (knots.length - 1))
    const path = new T.CatmullRomCurve3(knots.map(([x, y, z]) => new V(x, y, z)))
    const points = path.getPoints(n)
    for (let k = 0; k < layers + tufts; k++) {
      const fly = k >= layers,
        slices = fly ? 1 : 2
      const angle = fly
        ? (rnd() - 0.5) * 2.91
        : (((k + 1) % layers) / layers - 0.333) * 2.936 + (rnd() - 0.5) * 0.208
      const phase = rnd() * TAU,
        phase2 = rnd() * TAU
      const tintScale = (fly ? 1.31 : 1.091) + 0.297 * rnd()
      const spread = fly ? 0.111 + rnd() * 0.289 : 1.168 + 0.298 * rnd()
      const length = (0.267 + 0.681 * rnd()) * (knots[1][3] + knots[2][3]) * 0.5
      const bend = fly ? 0.48 : 0.083
      const forward = rnd() > 0.5
      side.set(...axis)
      for (let j = 0; j <= n; j++) {
        const t = j / n,
          idx = Math.floor(t * (knots.length - 1))
        const r = mix(knots[idx][3], knots[min(knots.length - 1, idx + 1)][3], t * (knots.length - 1) - idx)
        tangent.subVectors(points[min(n, j + 2)], points[max(0, j - 2)]).normalize()
        side.addScaledVector(tangent, -tangent.dot(side)).normalize()
        if (side.lengthSq() < 0.1) side.set(1, 0, 0)
        up.crossVectors(tangent, side).normalize()
        const spin = angle + sin(t * 4.217 + phase) * 0.273
        dir.copy(up).multiplyScalar(cos(spin)).addScaledVector(side, sin(spin))
        across.copy(side).multiplyScalar(cos(spin)).addScaledVector(up, -sin(spin))
        const s = smooth(0.421, 1, t),
          tip = s * s
        p.copy(points[j])
          .addScaledVector(tangent, length * tip * (fly ? 1.622 : 1.07))
          .addScaledVector(across, (r + length * s) * bend * sin(t * 6.083 + phase2))
        const c = tint.color
        const light = tintScale * (0.375 + 0.625 * smooth(0.039, 0.705, t))
        for (let col = 0; col <= slices; col++) {
          const q = (2 * col) / slices - 1,
            gradient = 1 - 0.129 * q * q
          const radius =
            (r + length * s * 0.276) * (fly ? 1.013 + sin(t * 7 + phase) * 0.33 : 0.813 - 0.675 * q * q)
          tmp
            .copy(p)
            .addScaledVector(dir, radius)
            .addScaledVector(across, q * spread * (r + length * s * 0.212))
          const v = pos.length / 3
          pos.push(tmp.x, tmp.y, tmp.z)
          color.push(c.r * light * gradient, c.g * light * gradient, c.b * light * gradient * (1.048 - 0.051 * t))
          uv.push(forward ? col / slices : 1 - col / slices, t)
          if (j > 0 && col > 0) {
            const b = v - slices - 1
            index.push(b - 1, v - 1, b, v - 1, v, b)
          }
        }
      }
    }
  }
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(color, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  g.computeVertexNormals()
  g.computeBoundingSphere()
  cached.set(id, g)
  return g
}
function attachFur(parent: T.Object3D, kind: Coat, mat: T.Material) {
  const hair = new T.Mesh(hairGeometry(kind), mat)
  hair.name = kind + 'Fibres' + parent.name
  hair.receiveShadow = true
  hair.castShadow = false
  parent.add(hair)
}

function mane(f: Forge) {
  const rock = f.stone
  f.ell([0, -0.11, 0.19], [0.887, 0.91, 0.701], rock ? slate : under, 22, 14)
  if (rock) {
    // 两圈凿刻卷云各自沿头颅法线朝外。卷边下的窝面凹入，侧面能读出盘绕的方向。
    for (let layer = 0; layer < 2; layer++) {
      const count = layer ? 12 : 15
      for (let i = 0; i < count; i++) {
        const a = ((i + layer * 0.5) * TAU) / count,
          c = cos(a),
          s = sin(a),
          r = layer ? 0.632 : 0.791
        const tilt = layer ? 0.618 : 1.057,
          edge = layer ? 0.818 : 1.041
        const origin = new V(s * r, c * r - 0.063, layer ? -0.237 : 0.071)
        const n = new V(s * sin(tilt), c * sin(tilt), -cos(tilt))
        const u = new V(-c, s, 0),
          v = new V(s * cos(tilt), c * cos(tilt), sin(tilt))
        const marker = new V()
        const trace = (a: number, r: number, h: number) => {
          return marker
            .copy(origin)
            .addScaledVector(n, h)
            .addScaledVector(u, cos(a) * r * edge)
            .addScaledVector(v, sin(a) * r * edge * 1.135)
        }
        const rings = [
          [-0.269, 0.094, 0.362],
          [-0.104, 0.206, 0.586],
          [0.031, 0.242, 0.721],
          [0.164, 0.226, 0.936],
          [0.215, 0.209, 1],
          [0.236, 0.171, 0.96],
          [0.194, 0.147, 0.696],
          [0.19, 0.093, 0.541],
          [0.186, 0.001, 0.538],
        ]
        f.strip(rings.length, 11, (j, _q, angle) => {
          const [height, radius, luma] = rings[j],
            p = trace(angle, radius, height)
          f.pt(p.x, p.y, p.z, layer ? granite : j < 3 ? slate : granite, luma)
        })
        const crest: Knot[] = []
        for (let j = 0; j <= 17; j++) {
          const t = j / 17,
            q = trace(a * 0.061 + j * 0.497, 0.189 - 0.169 * t, 0.211 + 0.038 * sin(t * PI))
          crest.push([q.x, q.y, q.z, 0.043 - 0.016 * t])
        }
        f.pipe(crest, layer ? jasper : granite, 7, 1, [n.x, n.y, n.z])
      }
    }
    return
  }
  sculptLocks(f, 'Mane')
}

function tail(f: Forge) {
  const rock = f.stone
  if (rock) {
    f.pipe(
      [
        [0, -0.038, -0.296, 0.261],
        [0, 0.202, 0.111, 0.213],
        [0, 0.51, 0.394, 0.181],
        [0, 0.685, 0.836, 0.19],
        [0, 0.575, 1.222, 0.224],
        [0, 0.24, 1.375, 0.258],
        [0, -0.103, 1.249, 0.24],
        [0, -0.178, 0.876, 0.224],
        [0, 0.036, 0.649, 0.198],
        [0, 0.219, 0.833, 0.184],
        [0, 0.181, 1.046, 0.091],
      ],
      granite,
      14,
      4
    )
    for (const d of sides) {
      const relief: Knot[] = []
      for (let i = 0; i <= 19; i++) {
        const a = (i / 19) * TAU * 1.268,
          r = 0.493 - 0.0172 * i
        relief.push([d * (0.177 + 0.0021 * i), 0.197 + r * sin(a), 0.924 - r * cos(a), i === 19 ? 0.005 : 0.038])
      }
      f.pipe(relief, jasper, 7, 1, [1, 0, 0])
      f.ell([d * 0.182, 0.207, 0.953], [0.071, 0.155, 0.14], slate, 9, 7)
    }
    return
  }
  sculptLocks(f, 'Tail')
}

function trunk(f: Forge) {
  if (!f.stone) sculptLocks(f, 'Ruff')
  f.grain = 3.56
  const rock = f.stone
  f.pipe(
    [
      [0, 2.238, -1.597, 0.318, 0.302],
      [0, 2.026, -1.346, 0.583, 0.749],
      [0, 1.977, -0.928, 0.756, 0.883],
      [0, 1.94, -0.423, 0.793, 0.813],
      [0, 1.968, 0.187, 0.69, 0.718],
      [0, 2.029, 0.694, 0.596, 0.556],
      [0, 2.006, 1.126, 0.623, 0.598],
      [0, 1.983, 1.611, 0.618, 0.559],
      [0, 1.965, 1.812, 0.462, 0.464],
      [0, 1.907, 1.935, 0.125, 0.226],
    ],
    rock ? granite : skin,
    22,
    3
  )
  f.pipe(
    [
      [0, 1.922, -0.813, 0.694, 0.728],
      [0, 2.168, -1.125, 0.735, 0.811],
      [0, 2.546, -1.357, 0.672, 0.707],
      [0, 2.813, -1.733, 0.495, 0.548],
    ],
    rock ? slate : skin,
    15,
    2
  )
  for (const d of sides) {
    f.ell([d * 0.294, 1.812, -1.234], [0.419, 0.58, 0.484], rock ? slate : muscle, 12, 8, [
      0.191,
      d * 0.174,
      d * 0.178,
    ])
    if (!rock) {
      for (let i = 0; i < 6; i++) {
        const q = i * 0.178
        f.pipe(
          [
            [d * (0.339 - q * 0.089), 1.417 + q * 0.245, q - 0.569, 0.12, 0.118, 0.63],
            [d * (0.421 - q * 0.092), 1.279 + q * 0.228, q - 0.459, 0.134, 0.104, 0.84],
            [d * (0.42 - q * 0.126), 1.231 + q * 0.204, q - 0.31, 0.104, 0.073, 1],
            [d * (0.4 - q * 0.123), 1.167 + q * 0.155, q - 0.149, 0.001, 0.001, 1],
          ],
          i % 2 ? under : pearl,
          7,
          2,
          [1, 0, 0],
          0.078
        )
      }
      for (let i = 0; i < 4; i++) {
        f.pipe(
          [
            [d * 0.439, 1.984 - i * 0.083, -1.266, 0.132, 0.127, 0.57],
            [d * 0.563, 1.789 - i * 0.12, -1.403, 0.132, 0.12, 0.88],
            [d * 0.625, 1.618 - i * 0.117, -1.517, 0.076, 0.083, 0.99],
            [d * 0.696, 1.411 - i * 0.136, -1.498, 0.001, 0.001, 1],
          ],
          i % 2 ? pearl : fur,
          7,
          2,
          [1, 0, 0],
          0.064
        )
      }
    }
  }
}

// 鞍与缰

function loopAt(f: Forge, c: Vec, r: number, w: number, p: Pigment, axis: Vec = [1, 0, 0], n = 12) {
  const d = new V(...axis).normalize(),
    u = new V(0, 1, 0)
  if (abs(d.y) > 0.89) u.set(0, 0, 1)
  const v = new V().crossVectors(d, u).normalize()
  u.crossVectors(v, d)
  const path: Knot[] = []
  for (let i = 0; i <= n; i++) {
    const q = new V(...c).addScaledVector(u, r * cos((TAU * i) / n)).addScaledVector(v, r * sin((TAU * i) / n))
    path.push([q.x, q.y, q.z, w])
  }
  f.pipe(path, p, 5, 1, axis)
}
function tassel(f: Forge, c: Vec, l: number) {
  const [x, y, z] = c
  // 绳结收束处做成三道交叉的棉绳，底下的穗丝按根结到丝梢渐细。
  f.ell(c, [0.081, 0.083, 0.084], red, 9, 5)
  for (let i = 0; i < 3; i++) {
    const a = i * 2.399
    loopAt(f, c, 0.069, 0.026, i === 1 ? silk : red, [cos(a), 0.17 + i * 0.084, sin(a)], 10)
  }
  for (let i = 0; i < 13; i++) {
    const a = (i * TAU) / 13,
      dx = 0.129 * sin(a),
      dz = 0.129 * cos(a)
    const h = l * (0.923 + sin(i * 16.129) * 0.079)
    f.pipe(
      [
        [x + dx * 0.216, y - 0.053, z + dz * 0.216, 0.018],
        [x + dx * 0.379, y - 0.124, z + dz * 0.379, 0.028],
        [x + dx * 0.558, y - 0.221, z + dz * 0.546 + 0.018, 0.032],
        [x + dx * 0.841, y - h * 0.937, z + dz * 0.821 + 0.041, 0.029],
        [x + dx * 0.943, y - h, z + dz * 0.955 + 0.061, 0.009],
      ],
      i % 3 === 0 ? red : silk,
      5
    )
  }
  f.ring(y - 0.107, x, z, 0.056, 0.016, bronze, 11)
  f.ring(y - 0.131, x, z, 0.069, 0.009, brass, 11)
}
const bellHeight = 5.734,
  bellZ = 1.128,
  bellScale = 1.344,
  bodyLength = 1.268
function crossbeam(f: Forge) {
  const profile: number[][] = [
    [-1.28, 0.104, 0.099, 0.59],
    [-1.254, 0.111, 0.118, 0.67],
    [-1.136, 0.113, 0.117, 0.73],
    [-0.98, 0.113, 0.106, 0.95],
    [-0.616, 0.109, 0.109, 1],
    [-0.113, 0.111, 0.114, 0.85],
    [0.113, 0.111, 0.114, 0.85],
    [0.616, 0.109, 0.109, 1],
    [0.98, 0.113, 0.106, 0.95],
    [1.136, 0.113, 0.117, 0.73],
    [1.254, 0.111, 0.118, 0.67],
    [1.28, 0.104, 0.099, 0.59],
  ]
  const box = (x: number) => Math.sign(x) * abs(x) ** 0.644
  function span(rows: number[][], p: Pigment) {
    f.strip(rows.length, 12, (i, _j, a) => {
      const [x, h, w, k = 1, off = 0] = rows[i]
      f.pt(x, 4.891 + off + h * box(cos(a)), 0.636 + w * box(sin(a)), p, k)
    })
  }
  span(profile, wood)
  const collar: number[][] = []
  for (const [x, r] of [
    [-0.161, 0.113],
    [-0.149, 0.162],
    [-0.109, 0.162],
    [-0.097, 0.149],
    [0.097, 0.149],
    [0.109, 0.162],
    [0.149, 0.162],
    [0.161, 0.113],
  ])
    collar.push([x, r, r])
  span(collar, bronze)
  for (const d of sides) {
    const crown = [
      [1.056, 0.134, 0.128, 0.78, 0],
      [1.085, 0.166, 0.151, 0.924, 0],
      [1.111, 0.156, 0.143, 0.71, 0.003],
      [1.21, 0.153, 0.156, 0.961, 0.016],
      [1.316, 0.161, 0.156, 1, 0.062],
      [1.338, 0.175, 0.168, 0.84, 0.078],
      [1.362, 0.141, 0.147, 1, 0.089],
      [1.376, 0.002, 0.002, 0.733, 0.073],
    ]
    for (const piece of crown) piece[0] *= d
    span(d < 0 ? crown.reverse() : crown, bronze)
    for (const z of sides) {
      const edge = (path: number[][], p: Pigment, w: number) => {
        f.pipe(
          path.map(([u, v, h, t = 1]): Knot => [d * u, 4.891 + v, 0.636 + z * h, w * t]),
          p,
          5,
          2,
          [0, 0, 1]
        )
      }
      edge(
        [
          [1.084, 0.081, 0.144],
          [1.132, 0.104, 0.124],
          [1.204, 0.117, 0.132],
          [1.309, 0.162, 0.144],
          [1.333, 0.143, 0.151],
          [1.327, -0.037, 0.142],
          [1.191, -0.09, 0.141],
          [1.134, -0.105, 0.128],
          [1.087, -0.093, 0.141],
        ],
        brass,
        0.011
      )
      edge(
        [
          [1.147, -0.074, 0.134, 0.212],
          [1.187, 0.041, 0.153],
          [1.253, 0.031, 0.156],
          [1.247, -0.009, 0.156],
          [1.212, -0.027, 0.154],
          [1.192, 0.04, 0.15, 0.219],
        ],
        gold,
        0.009
      )
      edge(
        [
          [0.242, 0.009, 0.117, 0.182],
          [0.354, -0.028, 0.114],
          [0.432, -0.016, 0.114],
          [0.443, 0.018, 0.116],
          [0.406, 0.021, 0.112],
          [0.408, 0.002, 0.116, 0.171],
        ],
        brass,
        0.007
      )
      edge(
        [
          [0.521, -0.029, 0.112, 0.176],
          [0.619, 0.014, 0.112],
          [0.701, 0.013, 0.112],
          [0.735, -0.006, 0.112],
          [0.707, -0.023, 0.112, 0.247],
        ],
        antique,
        0.008
      )
      edge(
        [
          [0.019, -0.127, 0.156],
          [0.088, -0.062, 0.152],
          [0.075, 0.028, 0.156],
          [0.024, 0.062, 0.156],
          [0.016, 0.005, 0.159, 0.14],
        ],
        brass,
        0.012
      )
    }
    for (const x of [0.848, 0.931, 0.998])
      loopAt(f, [d * x, 4.891, 0.636], 0.142, 0.029, x > 0.967 ? antique : red)
    loopAt(f, [d * 0.943, 4.711, 0.636], 0.116, 0.039, bronze, [0, 0, 1])
  }
}
function yoke(f: Forge) {
  // 受力路线为横梁、双缰、铜扣、皮鞍、胸带。
  f.ell([0, 2.565, 0.554], [0.717, 0.254, 0.854], dark, 16, 7)
  f.ell([0, 2.707, 0.55], [0.666, 0.144, 0.867], wood, 16, 7)
  crossbeam(f)
  const ranges: { start: number; end: number; k: number; d: number; side: number }[] = []
  for (const d of sides) {
    for (const side of [-1, 1]) {
      const start: Vec = [d * 0.941, 4.741, 0.636 + side * 0.072],
        mid: Vec = [d * 1.116, 3.427, 0.636 + side * 0.851]
      const end: Vec = [d * (side > 0 ? 1.058 : 0.908), 2.135, 0.636 + side * 0.718]
      const collect = (k: number, create: () => void) => {
        const start = f.pos.length
        create()
        ranges.push({ start, end: f.pos.length, d, side, k })
      }
      collect(0, () => f.rope(start, mid, 0.048, 6, 3))
      // 近钟口处的绳索由铜质导环绕过翻沿，防止钟身大幅摆动时绳索穿入内腔。
      const guide: Vec = [d * 1.23, 2.741, 0.836 + side * 0.842]
      collect(1, () => f.rope(mid, guide, 0.048, 2, 3))
      collect(3, () => {
        loopAt(f, guide, 0.051, 0.017, bronze, [d * 0.288, 0.857, side * 0.46], 9)
        f.rope(guide, end, 0.05, 3, 3)
      })
      collect(2, () => {
        loopAt(f, mid, 0.087, 0.037, red, [d * 0.749, 0, side * 0.652])
        loopAt(f, mid, 0.083, 0.033, silk, [d * 0.278, 0.812, side * 0.336])
        loopAt(f, mid, 0.066, 0.038, red, [d * 0.413, -0.585, -side * 0.694])
        const x = d * 1.162,
          z = 0.636 + side * 0.948
        f.pipe(
          [
            [mid[0], mid[1], mid[2], 0.047],
            [x, 3.342, z, 0.048],
            [x + d * 0.057, 3.248, z + side * 0.045, 0.042],
          ],
          red,
          7
        )
        tassel(f, [x + d * 0.065, 3.249, z + side * 0.064], 0.409)
      })
      // 后胯覆片承担绳端的拉力，受力环放在肌肉表面之外。
      const y = end[1],
        z = end[2]
      if (side > 0) {
        f.pipe(
          [
            [d * 0.556, 2.438, 1.063, 0.089, 0.049],
            [d * 0.699, 2.432, 1.106, 0.151, 0.061],
            [d * 0.926, 2.309, 1.202, 0.176, 0.058],
            [d * 0.989, 2.202, 1.294, 0.141, 0.057],
            [d * 1.031, 2.079, 1.396, 0.12, 0.047],
          ],
          bronze,
          8,
          2,
          [0, 0, 1]
        )
      }
      f.ell([end[0] - d * 0.037, y, z], [0.063, 0.131, 0.103], antique, 8, 5)
      f.ell([end[0] + d * 0.014, y, z], [0.041, 0.081, 0.067], dark, 8, 5)
      loopAt(f, end, 0.111, 0.025, brass)
      f.ell([end[0] + d * 0.048, y, z], [0.022, 0.041, 0.036], brass, 7, 4)
      const belt: Knot[] = []
      const front = side < 0
      for (let i = 0; i <= 13; i++) {
        const a = (i * PI) / 13
        belt.push([
          d * (front ? 0.817 : 0.703) * sin(a),
          (front ? 1.967 : 1.991) + (front ? 0.815 : 0.642) * cos(a),
          front ? -0.17 + 0.071 * cos(a) : 1.091 - 0.156 * cos(a),
          0.113,
          0.064,
        ])
      }
      f.pipe(belt, wood, 8, 1, [0, 0, 1])
      const lace = belt.map(([x, y, z]): Knot => [x * 1.068, y + (y - 1.975) * 0.066, z, 0.027])
      f.pipe(lace, brass, 6, 1, [0, 0, 1])
    }
    f.rope([d * 0.814, 2.171, -0.213], [d * 0.685, 2.049, 1.133], 0.055, 5)
    f.pipe(
      [
        [d * 0.574, 2.584, 0.772, 0.056],
        [d * 0.792, 2.482, 0.226, 0.067],
        [d * 0.861, 2.479, -0.295, 0.062],
        [d * 1.049, 2.422, -0.912, 0.081],
      ],
      red,
      8,
      2
    )
    f.pipe(
      [
        [d * 0.771, 2.338, -0.397, 0.09],
        [d * 1.067, 2.397, -0.786, 0.088],
        [d * 1.149, 2.347, -1.189, 0.081],
        [d * 1.137, 2.178, -1.394, 0.078],
        [d * 1.095, 2.064, -1.486, 0.074],
      ],
      silk,
      9,
      3,
      [1, 0, 0],
      0.101
    )
    f.ell([d * 1.095, 2.067, -1.486], [0.082, 0.072, 0.091], bronze, 8, 5)
    loopAt(f, [d * 1.095, 1.987, -1.501], 0.098, 0.026, brass, [d * 0.65, 0, -0.77])
    tassel(f, [d * 1.115, 1.842, -1.536], 0.446)
  }
  // 鞍座随腰背伸长。整条缰绳由胸带受力点渐变到横梁的新位置。
  for (let i = 0; i < f.pos.length; i += 3) {
    const y = f.pos[i + 1],
      z = f.pos[i + 2]
    const k = smooth(2.14, 3.56, y)
    f.pos[i] *= 1 + 0.344 * k
    f.pos[i + 1] = y + (max(0, y - 2.48) * (bellHeight - 4.891)) / (4.891 - 2.48)
    f.pos[i + 2] = z * bodyLength + k * (bellZ - 0.636 * bodyLength)
  }
  // 上下两段缰绳在结点处跟随铜钟，横木端和鞍座端不移动。
  // 将两轴旋转的分量预展开成有限的形变目标，全套缰绳仍只占一次绘制。
  const morph = (f.tension = Array.from({ length: 5 }, () => new Float32Array(f.pos.length)))
  for (const range of ranges) {
    const { start, end, k, d, side } = range
    for (let i = start; i < end; i += 3) {
      const h = f.pos[i + 1]
      const blend = k < 2 ? 1 - sat((h - 2.833) / 0.921) : k === 3 ? 1 : 0
      const x = d * mix(1.486, 1.405, blend),
        y = mix(-1.974, -2.901, blend),
        z = side * mix(1.069, 1.073, blend)
      const w = k === 0 ? sat((5.537 - h) / 1.783) : k === 3 ? sat((h - 2.135) / 0.698) : 1
      morph[0][i] = -w * y
      morph[0][i + 1] = w * x
      morph[1][i] = w * x
      morph[1][i + 1] = w * y
      morph[2][i + 1] = -w * z
      morph[2][i + 2] = w * y
      morph[3][i + 1] = w * y
      morph[3][i + 2] = w * z
      morph[4][i + 2] = w * x
    }
  }
}
function gorget(f: Forge) {
  const n = 15
  const band: Knot[] = []
  for (let i = 0; i <= n; i++) {
    const a = (i * TAU) / n
    band.push([0.748 * sin(a), 2.179 + 0.418 * cos(a), -1.336 + 0.673 * cos(a), 0.099])
  }
  f.pipe(band, red, 10)
  for (const shift of [-0.132, 0.132]) {
    f.pipe(
      band.map(([x, y, z]): Knot => [1.017 * x, y + shift, z - shift * 0.57, 0.039]),
      brass,
      7
    )
  }
  for (const d of sides) {
    f.pipe(
      [
        [d * 0.626, 2.184, -1.253, 0.122],
        [d * 0.71, 1.948, -1.471, 0.136],
        [d * 0.586, 1.692, -1.574, 0.161],
        [d * 0.328, 1.563, -1.692, 0.142],
        [0, 1.542, -1.817, 0.142],
      ],
      red,
      10,
      3
    )
    loopAt(f, [d * 0.607, 1.648, -1.597], 0.173, 0.052, brass, [d * 0.668, 0, -0.747])
    f.ell([d * 0.628, 1.625, -1.658], [0.074, 0.121, 0.08], silk, 8, 5)
    f.pipe(
      [
        [d * 0.647, 1.601, -1.663, 0.085],
        [d * 0.667, 1.413, -1.687, 0.079],
        [d * 0.726, 1.243, -1.595, 0.044],
      ],
      red,
      8,
      2
    )
    f.pipe(
      [
        [d * 0.632, 1.566, -1.642, 0.073],
        [d * 0.496, 1.393, -1.711, 0.076],
        [d * 0.538, 1.257, -1.703, 0.044],
      ],
      silk,
      8,
      2
    )
    f.ell([d * 0.808, 2.343, -0.392], [0.135, 0.174, 0.188], bronze, 12, 6)
    loopAt(f, [d * 0.906, 2.353, -0.392], 0.124, 0.034, brass)
    f.pipe(
      [
        [d * 0.69, 2.286, -0.39, 0.156],
        [d * 0.796, 1.959, -0.254, 0.123],
        [d * 0.795, 1.629, -0.296, 0.12],
        [d * 0.518, 1.347, -0.458, 0.1],
        [d * 0.181, 1.24, -0.54, 0.078],
      ],
      antique,
      9,
      2
    )
  }
  f.ell([0, 1.497, -1.912], [0.308, 0.255, 0.21], brass, 14, 9)
  loopAt(f, [0, 1.753, -1.937], 0.137, 0.037, antique, [0, 0, 1])
  f.pipe(
    [
      [-0.27, 1.468, -1.973, 0.033],
      [0, 1.479, -2.108, 0.033],
      [0.27, 1.468, -1.973, 0.033],
    ],
    dark,
    5,
    2
  )
  f.ring(1.491, 0, -1.913, 0.271, 0.026, gold, 14)
}

// 腿部局部坐标均沿 -Y。前后腿分组缩放在外层实施，IK 长度仅做少量补偿。
function shoulder(f: Forge, front: boolean) {
  f.grain = 2.15
  const coat = f.stone ? granite : skin,
    high = f.stone ? granite : muscle
  if (front) {
    f.pipe(
      [
        [0, 0.458, 0, 0.021, 0.034, 0.8],
        [0, 0.358, 0, 0.331, 0.37, 0.96],
        [0, 0.116, -0.071, 0.432, 0.507, 1],
        [0, -0.232, -0.028, 0.409, 0.445, 0.95],
        [0, -0.491, 0.019, 0.331, 0.351, 0.91],
        [0, -0.784, 0, 0.274, 0.302, 0.87],
        [0, -0.924, 0.031, 0.179, 0.198, 0.81],
        [0, -1.01, 0.047, 0.001, 0.001, 0.71],
      ],
      coat,
      15,
      2
    )
    f.ell([0, -0.143, -0.226], [0.301, 0.453, 0.302], high, 12, 8, [0.122, 0, 0])
  } else {
    f.pipe(
      [
        [0, 0.426, 0, 0.118, 0.104, 0.75],
        [0, 0.306, 0.046, 0.333, 0.428, 0.97],
        [0, 0.037, 0.072, 0.442, 0.554, 0.99],
        [0, -0.309, 0.025, 0.42, 0.52, 0.97],
        [0, -0.573, -0.057, 0.332, 0.387, 0.88],
        [0, -0.829, -0.002, 0.25, 0.271, 0.8],
        [0, -0.953, 0.045, 0.132, 0.129, 0.75],
        [0, -1.018, 0.049, 0.008, 0.009, 0.71],
      ],
      coat,
      14,
      2
    )
    f.ell([0, -0.329, -0.235], [0.32, 0.529, 0.281], high, 12, 8, [0.223, 0, 0])
  }
  if (!f.stone) {
    // 三角肌绕肩胛下缘，肱三头肌在肘上收紧。后腿股外肌脊向后膝弧形汇合。
    f.grain = 1.376
    for (const d of sides) {
      const off = front ? -0.144 : 0.106
      f.pipe(
        [
          [d * 0.134, 0.226, off + 0.024, 0.167, 0.139, 0.558],
          [d * 0.251, 0.024, off + 0.038, 0.208, 0.236, 0.91],
          [d * 0.287, -0.182, off, 0.191, 0.219, 0.964],
          [d * 0.259, -0.412, off - 0.056, 0.145, 0.158, 1],
          [d * 0.181, -0.607, off - 0.063, 0.121, 0.143, 0.852],
          [d * 0.118, -0.779, off + 0.029, 0.092, 0.094, 0.736],
        ],
        muscle,
        11,
        2
      )
      f.pipe(
        [
          [d * 0.203, 0.207, -off + 0.07, 0.125, 0.13, 0.744],
          [d * 0.324, -0.067, -off + 0.033, 0.136, 0.192, 0.941],
          [d * 0.283, -0.294, -off, 0.159, 0.184, 0.924],
          [d * 0.216, -0.485, -off + 0.053, 0.142, 0.136, 0.843],
          [d * 0.143, -0.667, -off + 0.076, 0.083, 0.084, 0.724],
          [d * 0.072, -0.776, -off + 0.144, 0.026, 0.036, 0.539],
        ],
        skin,
        10,
        2
      )
    }
  }
  if (f.stone)
    for (const d of sides) {
      const path: Knot[] = []
      const s = front ? 0.439 : 0.456
      for (let i = 0; i <= 16; i++) {
        const a = 0.479 * i,
          r = 0.289 - 0.0137 * i
        path.push([d * (s - r * r * 0.97), 0.012 + r * cos(a), r * sin(a), 0.028])
      }
      f.pipe(path, jasper, 6, 1, [1, 0, 0])
      f.pipe(
        [
          [d * (s - 0.043), -0.215, -0.082, 0.009],
          [d * (s - 0.045), -0.336, 0.026, 0.027],
          [d * (s - 0.089), -0.442, 0.115, 0.023],
          [d * (s - 0.125), -0.556, 0.106, 0.004],
        ],
        jasper,
        6,
        2
      )
      f.pipe(
        [
          [d * (s - 0.056), -0.236, 0.066, 0.012],
          [d * (s - 0.082), -0.265, 0.176, 0.025],
          [d * (s - 0.087), -0.347, 0.196, 0.008],
        ],
        brass,
        6,
        2
      )
    }
}
function ridge(f: Forge) {
  // 甲缘前后垂落，中间拱起，露出肩关节的肌肉转折。
  const n = 32
  const profile = [
    [0.001, 0.617, 535, 0.43],
    [0.165, 0.611, 551, 0.921],
    [0.299, 0.585, 596, 1],
    [0.411, 0.527, 701, 0.918],
    [0.469, 0.474, 744, 0.834],
    [0.5, 0.431, 782, 0.819],
    [0.528, 0.374, 801, 0.792],
    [0.559, 0.311, 1620, 0.744],
    [0.58, 0.246, 1660, 0.98],
    [0.593, 0.181, 1759, 0.921],
    [0.6, 0.096, 1851, 0.91],
    [0.605, 0.052, 1898, 1],
    [0.58, 0.038, 1910, 0.861],
    [0.543, 0.076, 1942, 0.436],
    [0.528, 0.117, 1954, 0.309],
  ]
  const rims: Knot[][] = [[], [], []]
  f.strip(
    profile.length,
    n + 1,
    (i, j) => {
      const a = (j * TAU) / n
      const [r, h, label, shade] = profile[i]
      const arch = (0.117 - 0.243 * cos(a) ** 2) * smooth(0.316, 0.619, r)
      const x = r * sin(a),
        y = h + arch,
        z = 1.172 * r * cos(a) - 0.056
      f.tu = (2.331 * j) / n + 0.16
      f.tv = (label - 300) / 1700
      f.pt(x, y, z, i >= 7 && i < 12 ? pauldrons : i < 7 ? antique : bronze, shade)
      if (i === 6) rims[0].push([x, y, z, 0.013])
      if (i === 8) rims[1].push([x, y, z, 0.011])
      if (i === 11) rims[2].push([x, y, z, 0.022])
    },
    false,
    true
  )
  for (const rim of rims) f.pipe(rim, brass, 5, 1, [0, 1, 0])
  for (const d of sides) {
    for (let j = 0; j < 5; j++) {
      const a = (0.151 + 0.17 * j) * PI
      f.ell(
        [d * 0.501 * sin(a), 0.436 + 0.057 - 0.14 * cos(a) ** 2, 0.586 * cos(a) - 0.055],
        [0.022, 0.022, 0.022],
        brass,
        7,
        4
      )
    }
    // 叠压的窄脊铜片与衔环扣。
    f.pipe(
      [
        [d * 0.188, 0.601, -0.056, 0.062, 0.029],
        [d * 0.397, 0.557, -0.056, 0.122, 0.03],
        [d * 0.511, 0.484, -0.056, 0.132, 0.034],
        [d * 0.591, 0.369, -0.056, 0.115, 0.036],
        [d * 0.612, 0.246, -0.056, 0.087, 0.034],
        [d * 0.609, 0.158, -0.056, 0.071, 0.03],
        [d * 0.59, 0.094, -0.056, 0.011, 0.014],
      ],
      bronze,
      8,
      2,
      [0, 0, 1]
    )
    for (const s of sides) {
      f.pipe(
        [
          [d * 0.29, 0.599, -0.056 + s * 0.08, 0.009],
          [d * 0.454, 0.556, -0.056 + s * 0.119, 0.012],
          [d * 0.551, 0.464, -0.056 + s * 0.124, 0.011],
          [d * 0.61, 0.338, -0.056 + s * 0.104, 0.01],
          [d * 0.631, 0.212, -0.056 + s * 0.066, 0.012],
          [d * 0.589, 0.1, -0.056, 0.003],
        ],
        brass,
        5,
        2
      )
    }
    f.ell([d * 0.625, 0.286, -0.056], [0.037, 0.073, 0.069], dark, 10, 6)
    loopAt(f, [d * 0.641, 0.29, -0.056], 0.071, 0.014, brass, [1, 0, 0], 13)
    f.ell([d * 0.661, 0.29, -0.056], [0.02, 0.035, 0.033], gold, 9, 5)
    f.ell([d * 0.607, 0.147, -0.056], [0.021, 0.024, 0.027], brass, 7, 4)
  }
}
function lowerLeg(f: Forge, front: boolean) {
  f.grain = 1.45
  const coat = f.stone ? granite : skin
  f.pipe(
    [
      [0, 0.237, 0, 0.095, 0.091],
      [0, 0.135, 0.029, 0.243, 0.263],
      [0, -0.089, 0.029, 0.287, 0.297],
      [0, -0.354, 0.021, 0.264, 0.247],
      [0, -0.619, 0, 0.202, 0.211],
      [0, -0.947, 0, 0.184, 0.174],
      [0, -1.082, -0.017, 0.116, 0.121],
      [0, -1.17, 0, 0.003, 0.007],
    ],
    coat,
    12,
    2
  )
  if (!f.stone)
    for (const d of sides) {
      const z = front ? -0.078 : 0.093
      f.pipe(
        [
          [d * 0.118, 0.03, z + 0.071, 0.071, 0.063],
          [d * 0.196, -0.146, z, 0.123, 0.138],
          [d * 0.173, -0.315, z - 0.093, 0.094, 0.095],
          [d * 0.142, -0.488, z - 0.095, 0.066, 0.056],
          [d * 0.138, -0.739, z - 0.03, 0.027, 0.036],
        ],
        muscle,
        9,
        2
      )
    }
  if (front || f.stone) return
  for (const d of sides) {
    f.pipe(
      [
        [d * 0.13, -0.046, 0.115, 0.118, 0.104],
        [d * 0.162, -0.233, 0.155, 0.093, 0.102],
        [d * 0.099, -0.474, 0.248, 0.024, 0.054],
        [d * 0.12, -0.551, 0.317, 0.003, 0.002],
      ],
      pearl,
      8,
      2,
      [1, 0, 0],
      0.07
    )
  }
}
function metatarsal(f: Forge) {
  f.pipe(
    [
      [0, 0.165, 0.043, 0.021],
      [0, 0.074, 0.042, 0.189],
      [0, -0.108, 0.021, 0.187],
      [0, -0.329, -0.018, 0.157],
      [0, -0.555, 0, 0.184],
      [0, -0.66, 0, 0.01],
    ],
    f.stone ? granite : skin,
    10,
    2
  )
  f.ring(-0.286, 0, 0, 0.18, 0.026, brass, 14)
  f.ring(-0.356, 0, 0, 0.182, 0.025, bronze, 14)
}

function lionPaw(f: Forge) {
  // 掌心向五指肌群分叉，趾背与角质爪鞘之间留深色折边。前后足复用相同几何。
  const pad = dye(0x27232e, 0.037, 0.745),
    knuckle = dye(0x4d4b56, 0.024, 0.687)
  f.grain = 1.497
  f.pipe(
    [
      [0, 0.201, 0.056, 0.087, 0.098, 0.48],
      [0, 0.122, 0.045, 0.177, 0.184, 0.61],
      [0, 0.036, 0.018, 0.189, 0.198, 0.86],
      [0, -0.057, -0.013, 0.214, 0.237, 0.994],
      [0, -0.102, -0.061, 0.25, 0.257, 0.98],
      [0, -0.183, -0.106, 0.292, 0.261, 0.847],
      [0, -0.257, -0.132, 0.284, 0.262, 0.676],
      [0, -0.329, -0.162, 0.214, 0.191, 0.482],
      [0, -0.361, -0.148, 0.093, 0.083, 0.286],
    ],
    muscle,
    16,
    2
  )
  f.ell([0, -0.332, -0.106], [0.209, 0.053, 0.17], pad, 10, 5)
  f.grain = 0
  for (let i = 0; i < 4; i++) {
    const x = [-0.269, -0.097, 0.094, 0.266][i],
      edge = i === 0 || i === 3
    const z = [-0.347, -0.444, -0.451, -0.334][i],
      dy = edge ? -0.019 : 0
    const w = edge ? 0.893 : 1
    f.pipe(
      [
        [x * 0.122, 0.048, 0.054, 0.047, 0.062, 0.541],
        [x * 0.493, -0.017, -0.072, 0.068, 0.064, 0.831],
        [x * 0.728, -0.084, z * 0.491, 0.083, 0.091, 0.98],
        [x * 0.929, -0.135 + dy, z * 0.779, 0.096, 0.112, 0.94],
        [x, -0.211 + dy * 0.47, z, 0.107 * w, 0.153 * w, 0.95],
        [x * 1.02, -0.223, z - 0.051, 0.097 * w, 0.131 * w, 0.807],
        [x * 1.036, -0.243, z - 0.102, 0.068 * w, 0.089 * w, 0.722],
        [x * 1.065, -0.253, z - 0.12, 0.021, 0.035, 0.472],
      ],
      knuckle,
      11,
      2
    )
    f.ell([x, -0.313, z + 0.021], [0.083 * w, 0.071, 0.122 * w], pad, 10, 5, [0.069, -x * 0.34, -x * 0.285])
    f.pipe(
      [
        [x * 0.861, -0.128, z * 0.69, 0.026],
        [x * 0.945, -0.117, z * 0.83, 0.063],
        [x, -0.123, z, 0.084 * w],
        [x * 1.022, -0.171, z - 0.061, 0.082 * w],
        [x * 1.055, -0.202, z - 0.108, 0.059 * w],
      ],
      skin,
      8,
      2
    )
    const cuticle: Knot[] = []
    for (let j = 0; j <= 8; j++) {
      const a = 0.123 + (PI * j) / 8
      cuticle.push([
        x * 1.03 + 0.069 * w * cos(a),
        -0.197 + 0.113 * w * sin(a),
        z - 0.104 + 0.029 * sin(a),
        0.009 + 0.008 * sin(a),
      ])
    }
    f.pipe(cuticle, pad, 5)
    const d = 1 + abs(x) * 0.23
    f.pipe(
      [
        [x * d, -0.137, z - 0.049, 0.053 * w, 0.068 * w, 0.254],
        [x * d, -0.145, z - 0.092, 0.062 * w, 0.079 * w, 0.342],
        [x * d * 1.015, -0.154, z - 0.129, 0.058 * w, 0.068 * w, 0.635],
        [x * d * 1.039, -0.194, z - 0.18 * w, 0.047 * w, 0.059 * w, 0.911],
        [x * d * 1.076, -0.259, z - 0.21 * w, 0.031 * w, 0.038 * w, 0.98],
        [x * d * 1.094, -0.362 + dy * 0.512, z - 0.228 * w, 0.001, 0.001, 0.798],
      ],
      claw,
      11,
      2
    )
  }
  for (const d of sides)
    for (let i = 0; i < 3; i++) {
      f.pipe(
        [
          [d * 0.104, 0.154, 0.128 - i * 0.076, 0.056],
          [d * 0.203, 0.039, 0.119 - i * 0.072, 0.059],
          [d * 0.245, -0.046, 0.122 - i * 0.077, 0.049],
          [d * 0.261, -0.107, 0.131 - i * 0.096, 0.003],
        ],
        i === 2 ? pearl : under,
        6,
        2
      )
    }
  for (let i = 1; i < f.pos.length; i += 3) f.pos[i] = max(-0.374, f.pos[i])
}

function paw(f: Forge) {
  if (!f.stone) return lionPaw(f)
  const coat = f.stone ? granite : muscle
  f.pipe(
    [
      [0, 0.151, 0.032, 0.096, 0.119],
      [0, 0.076, 0.005, 0.214, 0.208],
      [0, -0.106, -0.045, 0.323, 0.334],
      [0, -0.224, -0.099, 0.375, 0.391],
      [0, -0.333, -0.09, 0.314, 0.35],
      [0, -0.372, -0.116, 0.095, 0.076],
    ],
    coat,
    14,
    2
  )
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.188,
      z = -0.424 + abs(x) * 0.385,
      y = -0.235 + 0.05 * abs(x)
    f.ell([x, y, z], [0.117, 0.151, 0.187], coat, 12, 8, [0.18, -x * 0.42, -x * 0.39])
    const d = 1 + abs(x) * 0.22
    f.pipe(
      [
        [x * d, y + 0.052, z - 0.062, 0.061, 0.057, 0.52],
        [x * d, y + 0.057, z - 0.136, 0.063, 0.075, 0.71],
        [x * d, y + 0.013, z - 0.194, 0.049, 0.062, 0.96],
        [x * d, y - 0.049, z - 0.222, 0.028, 0.034, 1],
        [x * d, y - 0.137, z - 0.239, 0.001, 0.001, 1],
      ],
      f.stone ? jasper : claw,
      8,
      2
    )
  }
  // 趾垫受力后形成平整的足底，阻止扫掠曲面在底部的切线翻折。
  for (let i = 1; i < f.pos.length; i += 3) f.pos[i] = max(-0.374, f.pos[i])
}

// 腕甲

const foreProfile = [
  [-0.968, 0.192, 0.49],
  [-0.965, 0.262, 0.76],
  [-0.945, 0.281, 0.911],
  [-0.898, 0.273, 0.894],
  [-0.841, 0.275, 0.792],
  [-0.812, 0.296, 0.879],
  [-0.731, 0.303, 0.842],
  [-0.716, 0.294, 0.667],
  [-0.657, 0.296, 0.824],
  [-0.471, 0.322, 0.882],
  [-0.329, 0.349, 0.921],
  [-0.284, 0.356, 0.75],
  [-0.257, 0.378, 0.827],
  [-0.226, 0.381, 0.838],
  [-0.124, 0.399, 0.963],
  [-0.086, 0.412, 1],
  [-0.064, 0.403, 0.827],
  [-0.052, 0.341, 0.605],
  [-0.077, 0.293, 0.399],
]
function guardRadius(y: number) {
  for (let i = 2; i <= 16; i++) {
    const [v, r] = foreProfile[i]
    const [a, b] = foreProfile[i - 1]
    if (y <= v) return mix(b, r, sat((y - a) / (v - a)))
  }
  return 0.403
}
function guardPoint(a: number, y: number, depth: number): Vec {
  const r = guardRadius(y) + depth
  const h =
    y +
    0.081 * smooth(-0.376, -0.058, y) * cos(a * 2) +
    0.018 * cos(a * 4) * smooth(-0.203, -0.06, y) -
    0.022 * cos(a) * smooth(-0.816, -0.961, y)
  return [r * sin(a), h, r * cos(a)]
}
function guardBand(f: Forge, d: number, torn: boolean) {
  const n = 30
  const heat = warm[d < 0 ? 0 : 1]
  const section = (pieces: number[][], irregular = false) => {
    f.strip(pieces.length, n, (i, j, a) => {
      let [y, r, value = 1] = pieces[i]
      if (irregular && (y === -0.336 || y === -0.664)) {
        const k = 1.069 + 0.684 * cos(a)
        const breakage = (0.091 + 0.057 * sin(j * 1.841) + 0.062 * sin(j * 4.915)) * k
        y += y === -0.336 ? -breakage : breakage
        r = guardRadius(y) + (r > 0.26 ? 0.01 : -0.044)
      }
      f.pt(...guardPoint(a, y, r - guardRadius(y)), irregular && y < -0.337 && y > -0.66 ? antique : iron, value)
    })
  }
  if (!torn) section(foreProfile)
  else {
    section(
      [
        ...foreProfile.slice(0, 8),
        [-0.664, 0.308],
        [-0.664, 0.212, 0.58],
        [-0.816, 0.223, 0.51],
        [-0.928, 0.196, 0.43],
      ],
      true
    )
    section([[-0.102, 0.293, 0.47], [-0.336, 0.218, 0.49], [-0.336, 0.378, 0.87], ...foreProfile.slice(11)], true)
  }
  const inlay = (path: number[][], a: number, p: Pigment, width: number, height = 0, steps = 1) => {
    const out: Knot[] = path.map(([u, y, ratio = 1]) => [
      ...guardPoint(a + u, y, height),
      width * ratio,
      width * ratio * 0.945,
    ])
    f.pipe(out, p, 4, steps, [sin(a), 0, cos(a)])
  }
  const rim = (y: number, w: number, p: Pigment, offset = 0) => {
    const path: Knot[] = []
    for (let j = 0; j <= n; j++) path.push([...guardPoint((j * TAU) / n, y, offset), w])
    f.pipe(path, p, 5, 1, [0, 1, 0])
  }
  rim(-0.948, 0.018, brass)
  rim(-0.929, 0.006, antique)
  rim(-0.841, 0.009, brass)
  rim(-0.821, 0.013, bronze)
  rim(-0.731, 0.015, brass)
  rim(-0.709, 0.006, antique)
  rim(-0.277, 0.015, antique)
  rim(-0.253, 0.012, brass)
  rim(-0.229, 0.005, bronze)
  rim(-0.088, 0.014, brass)
  for (let i = 0; i < 9; i++) {
    const a = (TAU * (i + 0.185)) / 9
    f.ell(guardPoint(a, -0.777, 0.004), [0.026, 0.027, 0.026], brass, 8, 5)
    f.ell(guardPoint(a, -0.767, 0.025), [0.011, 0.011, 0.011], gold, 5, 3)
  }
  // 甲缘在肘窝处让位，卷云细线跟随边沿的弧度。
  for (let i = 0; i < 5; i++) {
    const a = (TAU * (i + 0.25)) / 5
    inlay(
      [
        [-0.617, -0.202, 0.32],
        [-0.463, -0.166],
        [-0.348, -0.137],
        [-0.233, -0.147],
        [-0.19, -0.182],
        [-0.247, -0.193],
        [-0.303, -0.174, 0.55],
        [-0.225, -0.177, 0.06],
      ],
      a,
      brass,
      0.008,
      0.004,
      2
    )
    inlay(
      [
        [-0.447, -0.208, 0.1],
        [-0.128, -0.203],
        [-0.024, -0.17],
        [0.069, -0.141],
        [0.166, -0.158],
        [0.182, -0.186],
        [0.266, -0.201],
        [0.385, -0.175],
        [0.432, -0.141],
        [0.362, -0.131],
        [0.33, -0.153, 0.55],
        [0.411, -0.145, 0.05],
      ],
      a,
      i % 2 ? brass : heat,
      0.008,
      0.003,
      2
    )
    inlay(
      [
        [-0.58, -0.913, 0.08],
        [-0.235, -0.882],
        [-0.145, -0.901],
        [0.038, -0.916],
        [0.231, -0.896],
        [0.294, -0.87],
        [0.14, -0.871],
        [0.116, -0.892, 0.426],
      ],
      a,
      brass,
      0.007,
      0.003,
      2
    )
  }
  for (const s of sides) {
    const a = (PI / 2) * s
    f.ell(guardPoint(a, -0.162, 0.007), [0.019, 0.055, 0.047], antique, 9, 5)
    f.ell(guardPoint(a, -0.162, 0.024), [0.016, 0.034, 0.032], brass, 8, 5)
  }
  if (torn) return
  for (let i = 0; i < 2; i++) {
    const a = i * PI - d * 0.415
    const cloud: number[][] = [
      [-1.22, -0.674, 0.04],
      [-0.995, -0.619, 0.82],
      [-0.893, -0.536],
      [-0.726, -0.512],
      [-0.682, -0.436],
      [-0.538, -0.389],
      [-0.396, -0.405],
      [-0.263, -0.373],
      [-0.173, -0.392],
      [-0.073, -0.345],
      [0.098, -0.324],
      [0.327, -0.369],
      [0.397, -0.418],
      [0.42, -0.48],
      [0.296, -0.516],
      [0.192, -0.489],
      [0.211, -0.451, 0.69],
      [0.272, -0.443, 0.16],
    ]
    inlay(cloud, a, bronze, 0.018, 0.001, 2)
    inlay(cloud, a, brass, 0.008, 0.014, 2)
    const crest: number[][] = [
      [-0.838, -0.629, 0.12],
      [-0.639, -0.606],
      [-0.517, -0.561],
      [-0.552, -0.516],
      [-0.466, -0.483],
      [-0.356, -0.498],
      [-0.344, -0.56],
      [-0.253, -0.591],
      [-0.103, -0.579],
      [0.02, -0.524],
      [0.008, -0.444],
      [0.109, -0.413, 0.52],
      [0.188, -0.422, 0.06],
    ]
    inlay(crest, a, antique, 0.016, 0, 2)
    inlay(crest, a, brass, 0.007, 0.013, 2)
    inlay(
      [
        [-0.567, -0.672, 0.12],
        [-0.331, -0.615],
        [-0.166, -0.66],
        [0.043, -0.658],
        [0.192, -0.615],
        [0.239, -0.563],
        [0.347, -0.588],
        [0.524, -0.569],
        [0.633, -0.487],
        [0.64, -0.424],
        [0.872, -0.382],
        [1.132, -0.415],
        [1.341, -0.508, 0.046],
      ],
      a,
      brass,
      0.009,
      0.005,
      2
    )
    inlay(
      [
        [0.189, -0.655, 0.06],
        [0.321, -0.625],
        [0.51, -0.64],
        [0.669, -0.607],
        [0.832, -0.512],
        [0.918, -0.499],
        [1.068, -0.582],
        [0.992, -0.631, 0.6],
        [0.859, -0.597, 0.12],
      ],
      a,
      bronze,
      0.013,
      0.004,
      2
    )
    inlay(
      [
        [-0.434, -0.464, 0.05],
        [-0.324, -0.427],
        [-0.194, -0.438],
        [-0.136, -0.502],
        [-0.192, -0.531],
        [-0.251, -0.495, 0.18],
      ],
      a,
      heat,
      0.008,
      0.009,
      2
    )
  }
}
function gauntlet(f: Forge, d: number) {
  guardBand(f, d, false)
}
function fracture(f: Forge, d: number) {
  const hot = dye(0xffc34e, 0.055, 0.286, 2.821, 2)
  const rnd = randomSource(59466)
  const emit = (points: number[][], a: number, width: number) => {
    const line: Knot[] = points.map(([u, y, amp = 1]) => [...guardPoint(a + d * u, y, 0.015), width * amp])
    f.pipe(line, vein, 5)
    f.pipe(
      points.map(([u, y, amp = 1]): Knot => [...guardPoint(a + d * u, y, 0.023), width * amp * 0.524]),
      hot,
      4
    )
  }
  const a = PI - 0.28 * d
  for (let i = 0; i < 6; i++) {
    const q = (i * TAU) / 6 - 0.362,
      tang = cos(q),
      h = sin(q)
    const points: number[][] = [[0, -0.502, 1.84]]
    for (let j = 1; j <= 10; j++) {
      const u = tang * j * 0.153 + (rnd() - 0.5) * 0.221,
        v = -0.502 + h * j * 0.05 + (rnd() - 0.5) * 0.063
      if (v < -0.946 || v > -0.076) break
      points.push([u, v, (1.218 - j * 0.087) * (0.502 + rnd() * 0.704)])
      if ((j === 4 || j === 7) && v > -0.807 && v < -0.217) {
        emit(
          [
            [u, v],
            [u + 0.057 * tang, v + 0.036 * tang],
            [u + 0.16 * tang, v + 0.055 * tang + 0.021 * h, 0.56],
            [u + 0.192 * tang, v + 0.11 * tang + 0.026 * h, 0.14],
          ],
          a,
          0.006
        )
      }
    }
    emit(points, a, 0.011)
  }
}
function shards(f: Forge, d: number) {
  // 断口包含原护甲的翻边和内壁，缺失的中心部分让位于缠绕的绳结。
  guardBand(f, d, true)
  for (let i = 0; i < 6; i++) {
    const path: Knot[] = []
    for (let j = 0; j <= 24; j++) {
      const a = (j * TAU) / 24,
        y = -0.308 - i * 0.075 + 0.028 * cos(2 * a + i * 0.39),
        r = 0.318 + 0.084 * y
      path.push([r * sin(a), y, r * cos(a), 0.046])
    }
    f.pipe(path, i % 2 ? red : silk, 7, 1, [0, 1, 0])
  }
  for (const s of sides) {
    const path: Knot[] = []
    for (let i = 0; i <= 38; i++) {
      const a = (i * TAU) / 38
      path.push([
        0.173 * sin(2 * a) * s,
        -0.51 + 0.207 * cos(a),
        -0.294 - 0.041 * cos(3 * a) + s * 0.036 * sin(a),
        0.042,
      ])
    }
    f.pipe(path, s > 0 ? cord : silk, 7)
    f.pipe(
      [
        [s * 0.161, -0.327, -0.221, 0.021],
        [s * 0.105, -0.374, -0.343, 0.037],
        [s * 0.063, -0.47, -0.388, 0.036],
        [s * 0.118, -0.533, -0.371, 0.042],
        [s * 0.166, -0.64, -0.287, 0.046],
        [s * 0.238, -0.704, -0.147, 0.038],
      ],
      red,
      7,
      2
    )
  }
  f.pipe(
    [
      [-0.157, -0.346, -0.244, 0.006],
      [-0.091, -0.469, -0.386, 0.013],
      [0.059, -0.551, -0.392, 0.021],
      [0.109, -0.689, -0.277, 0.007],
    ],
    knotFire,
    6,
    2
  )
  f.ell([0, -0.515, -0.394], [0.039, 0.049, 0.026], vein, 10, 6)
}
function stoneAnklet(f: Forge) {
  const band = [
    [-0.785, 0.24, 1652],
    [-0.745, 0.299, 1652],
    [-0.716, 0.304, 1661],
    [-0.605, 0.322, 1866],
    [-0.593, 0.315, 1871],
    [-0.529, 0.24, 1878],
  ]
  f.strip(
    band.length,
    21,
    (i, j) => {
      const [y, r, label] = band[i],
        a = (TAU * j) / 20
      f.tu = (j / 20) * 0.992
      f.tv = (label - 300) / 1700
      f.pt(r * sin(a), y, r * cos(a), pauldrons)
    },
    false,
    false
  )
  f.ring(-0.718, 0, 0, 0.292, 0.025, brass, 14, 4)
  f.ring(-0.594, 0, 0, 0.31, 0.024, brass, 14, 4)
  f.pipe(
    [
      [-0.199, -0.214, 0.111, 0.028],
      [-0.248, -0.295, 0.162, 0.027],
      [-0.184, -0.397, 0.126, 0.027],
      [-0.128, -0.412, 0.092, 0.001],
    ],
    jasper,
    6,
    2
  )
  for (const d of sides) {
    f.ell([d * 0.274, -0.648, 0.002], [0.074, 0.089, 0.084], brass, 10, 6)
    f.ell([d * 0.33, -0.648, 0.002], [0.041, 0.052, 0.047], dark, 9, 6)
  }
}

// 创建与骨架

const down = new V(0, -1, 0)
function legRig(parent: T.Group, m: T.Material, stone: boolean, d: number, front: boolean) {
  const suffix = (front ? 'Fore' : 'Hind') + (d < 0 ? 'L' : 'R')
  const upper = build(
    parent,
    m,
    'Shoulder' + suffix,
    stone,
    (f) => shoulder(f, front),
    front ? 'Humerus' : 'Femur'
  )
  const lower = build(parent, m, 'Lower' + suffix, stone, (f) => lowerLeg(f, front), front ? 'Radius' : 'Shank')
  const bottom = front ? null : build(parent, m, 'Heel' + suffix, stone, metatarsal, 'Heel')
  const foot = build(parent, m, 'Paw' + suffix, stone, paw, 'Paw')
  const scale = stone ? (front ? 1 : 0.88) : front ? 1.038 : 0.941
  foot.scale.setScalar(scale)
  const target = group(lower, 'Knot' + suffix, [stone ? 0 : 0.091 * d, -0.502, stone ? -0.338 : -0.315])
  target.rotation.y = stone ? 0 : -d * 0.282
  const armourCenter = target.position.clone()
  const upperEdge = new V(...guardPoint(PI - d * 0.282, -0.318, 0.002))
  let shell: T.Mesh | undefined, crack: T.Mesh | undefined, rope: T.Mesh | undefined, plate: T.Mesh | undefined
  if (front) {
    if (!stone) {
      plate = build(upper, m, 'Pauldron' + suffix, stone, ridge, 'Pauldron')
      shell = build(lower, m, 'Gauntlet' + suffix, stone, (f) => gauntlet(f, d))
      crack = build(lower, m, 'Crack' + suffix, stone, (f) => fracture(f, d))
      rope = build(lower, m, 'Binding' + suffix, stone, (f) => shards(f, d))
    } else build(lower, m, 'GateAnklet' + suffix, stone, stoneAnklet, 'GateAnklet')
  }

  const hip = new V(),
    end = new V(),
    knee = new V(),
    footPos = new V(),
    axis = new V(),
    pole = new V(),
    tmp = new V()
  const aim = (bone: T.Object3D, start: T.Vector3, finish: T.Vector3, rest: number) => {
    tmp.subVectors(finish, start)
    bone.scale.y = tmp.length() / rest
    bone.position.copy(start)
    bone.quaternion.setFromUnitVectors(down, tmp.normalize())
  }
  function solve(
    body: T.Group,
    fore: number,
    out: number,
    rise: number,
    swing: number,
    mask: number,
    lines: number,
    exposed: number,
    free: boolean,
    shatter: number
  ) {
    const bit = d < 0 ? 1 : 2
    if (shell && crack && rope && plate) {
      shell.visible = !free && ((mask | exposed) & bit) === 0
      rope.visible = !free && !shell.visible
      crack.visible = shell.visible && !!(lines & bit)
      plate.visible = !free
    }
    if (stone) {
      hip.set(d * (front ? 0.656 : 0.55), front ? 2.155 : 1.981, front ? -0.947 : 1.332)
      footPos.set(d * (front ? 0.773 : 0.633) + out, 0.374 * scale + rise, (front ? -1.311 : 1.585) + fore)
    } else {
      hip.set(d * (front ? 0.692 : 0.564), front ? 2.264 : 1.962, front ? -1.201 : 1.713)
      footPos.set(d * (front ? 0.958 : 0.714) + out, 0.374 * scale + rise, (front ? -1.764 : 2.092) + fore)
    }
    hip.applyMatrix4(body.matrix)
    const reach = smooth(0, 0.899, shatter)
    if (reach) {
      hip.y += 0.093 * reach
      hip.z += 0.083 * reach
    }
    foot.position.copy(footPos)
    foot.rotation.set(swing, -d * 0.095, 0)
    end.copy(footPos)
    if (bottom) {
      end.y += 0.542
      end.z += 0.267 - 0.243 * max(-0.8, min(0.8, fore))
      aim(bottom, end, footPos, 0.555)
    }
    // 每帧从脚掌向肩胛反解。前肘朝后，后膝朝前，与瞬时身体倾角无关。
    axis.subVectors(end, hip)
    const distance = max(0.001, axis.length())
    axis.divideScalar(distance)
    const upperLen = front ? (stone ? 0.852 : 0.921) : 0.88,
      lowerLen = front ? (stone ? 1.017 : 1.083) : 0.793
    const grow = max(1, distance / (upperLen + lowerLen - 0.009))
    const along = 0.5 * (distance + ((upperLen * upperLen - lowerLen * lowerLen) * grow * grow) / distance)
    const bend = sqrt(max(0.001, (upperLen * grow) ** 2 - along * along))
    pole.set(0.076 * d, 0, front ? 1 : -1)
    pole.addScaledVector(axis, -axis.dot(pole)).normalize()
    knee.copy(hip).addScaledVector(axis, along).addScaledVector(pole, bend)
    // 强调受击腕甲上缘，固定足底，只让肩胛和肘部一起抬起。原地外的动作保留原求解。
    if (reach) {
      knee.x = mix(knee.x, d * 1.113, reach)
      knee.y = mix(knee.y, 1.456, reach)
      knee.z = mix(knee.z, -1.884, reach)
    }
    target.position.lerpVectors(armourCenter, upperEdge, reach)
    aim(upper, hip, knee, front ? 0.844 : 0.88)
    aim(lower, knee, end, 1)
  }
  return { solve, target, front, d }
}

export async function createBeast(stone = false) {
  const { mat, state } = beastMaterial()
  const fibres = stone ? null : fibreMaterial(state)
  const root = new T.Group()
  root.name = stone ? 'GateLion' : 'BellGuardian'
  const rig = group(root, 'LocalRig')
  const scale = stone ? 0.397 : 1
  rig.scale.setScalar(scale)
  const body = group(rig, 'Ribcage')
  const torso = build(body, mat, 'Torso', stone, trunk)
  if (!stone) torso.scale.z = bodyLength
  const neck = group(body, 'Neck', stone ? [0, 2.782, -1.758] : [0, 2.966, -2.157])
  const mouth = group(neck, 'Mouth')
  const mask = build(neck, mat, 'Face', stone, stone ? stoneFace : lionFace)
  const jaw = build(neck, mat, 'Jaw', stone, stone ? stoneJaw : lionJaw)
  jaw.position.set(0, stone ? -0.277 : -0.23, stone ? -0.346 : -0.372)
  const locks = build(neck, mat, 'Mane', stone, mane)
  const plume = build(body, mat, 'Tail', stone, tail)
  plume.position.set(0, 2.128, stone ? 1.626 : 2.143)
  if (!stone) plume.scale.set(1.14, 1.24, 1.094)
  const chin = group(jaw, 'ChinPivot', [0, -0.174, -0.512])
  if (fibres) {
    attachFur(locks, 'Mane', fibres.mat)
    attachFur(neck, 'Face', fibres.mat)
    attachFur(plume, 'Tail', fibres.mat)
    attachFur(chin, 'Chin', fibres.mat)
    chin.children[0].position.set(0, 0.174, 0.512)
    attachFur(torso, 'Ruff', fibres.mat)
  }
  const fit = group(body, 'Harness')
  if (stone) build(fit, mat, 'Collar', true, gorget)
  const harness = stone ? null : build(fit, mat, 'Yoke', false, yoke)
  const { bell, clapper } = stone ? { bell: new T.Group(), clapper: new T.Group() } : hangingBell(mat, true)
  if (!stone) {
    bell.position.set(0, bellHeight, bellZ)
    bell.scale.setScalar(bellScale)
    fit.add(bell)
  }
  const legs = [
    legRig(rig, mat, stone, -1, true),
    legRig(rig, mat, stone, 1, true),
    legRig(rig, mat, stone, -1, false),
    legRig(rig, mat, stone, 1, false),
  ]
  if (fibres) for (const d of ['L', 'R']) attachFur(rig.getObjectByName('PawFore' + d)!, 'Ankle', fibres.mat)
  const pivot = new V(0, 1.95, 0),
    offset = new V()
  let gait = 0
  function update(s: BeastState) {
    const time = s.time || 0,
      dt = max(0, min(0.08, s.dt || 0)),
      act = s.action || 'idle',
      t = sat(s.t || 0)
    const side = s.side === 'right' || s.side === 2 ? 1 : -1,
      second = s.phase === 2,
      free = !!s.free
    const speed = abs(s.speed || 0)
    const shatter = stone ? 0 : sat(s.shatter || 0)
    const travel = act === 'run' || act === 'idle' ? sat(speed / (scale * 2.6)) : 0
    gait = (gait + min(3.45, speed / (2.77 * scale)) * dt) % 1
    const stride = gait * TAU,
      breath = sin(time * (stone ? 2.32 : 1.947))
    const fast = act === 'pounce',
      swing = act === 'sweep',
      stomp = act === 'crush',
      chime = act === 'wave'
    const cast = fast || swing || stomp || chime
    const prep = cast ? pulse(0, 0.275, 0.422, t) : 0
    const leap = fast ? pulse(0.316, 0.502, 0.646, t) : 0
    const rear = stomp ? pulse(0.225, 0.469, 0.669, t) : 0
    const howl = chime ? pulse(0.135, 0.542, 0.745, t) : 0
    const slash = swing ? pulse(0.212, 0.54, 0.809, t) : 0
    const follow = swing ? pulse(0.553, 0.71, 0.985, t) : 0
    const land = cast ? pulse(0.578, 0.679, 0.888, t) : 0
    const knock = act === 'hit' ? pulse(0, 0.159, 0.94, t) : 0
    const bow = act === 'bow' ? smooth(0, 0.245, t) * (s.broken === 3 ? 1 : 1 - smooth(0.783, 1, t)) : 0
    const kneel = act === 'stagger' ? smooth(0, 0.109, t) * (1 - smooth(0.854, 1, t)) : 0
    const fall = act === 'dead' ? smooth(0, 0.696, t) : 0
    const low = (stone ? 1 : 0.918) * kneel + 0.796 * bow + (stone ? 0.788 : 0.728) * fall
    const bounce = travel * (0.052 * sin(2 * stride - 0.96) - 0.01)
    const pitch =
      0.014 * breath +
      0.025 * sin(stride - 0.2) * travel -
      0.088 * prep +
      0.11 * leap +
      0.438 * rear +
      0.199 * howl -
      0.147 * land +
      0.082 * knock -
      0.347 * low
    const height =
      0.039 * breath +
      bounce -
      0.184 * prep +
      0.462 * leap +
      0.52 * rear +
      0.115 * howl -
      0.238 * land -
      0.421 * low -
      0.137 * fall
    const shift = 0.142 * prep - 0.143 * leap - 0.103 * land + 0.131 * knock - 0.213 * low
    body.rotation.set(
      pitch,
      side * (-0.178 * slash + 0.306 * follow - 0.137 * knock),
      0.027 * sin(stride) * travel +
        side * (0.045 * slash - 0.124 * follow - 0.083 * knock - 0.089 * kneel) -
        0.107 * fall,
      'YXZ'
    )
    body.position.copy(pivot).applyQuaternion(body.quaternion).negate()
    body.position.y += 1.95 + height
    body.position.z += shift
    body.position.x =
      travel * 0.041 * cos(stride) + side * (-0.029 * slash + 0.116 * follow - 0.141 * kneel) - fall * 0.276
    if (shatter) {
      body.rotation.set(
        mix(pitch, -0.122, shatter),
        mix(body.rotation.y, -0.076 * side, shatter),
        mix(body.rotation.z, -0.138 * side, shatter),
        'YXZ'
      )
      body.position.copy(pivot).applyQuaternion(body.quaternion).negate()
      body.position.add(
        offset.set(
          mix(
            travel * 0.041 * cos(stride) + side * (-0.029 * slash + 0.116 * follow - 0.141 * kneel) - fall * 0.276,
            side * 0.105,
            shatter
          ),
          1.95 + mix(height, -0.192, shatter),
          mix(shift, -0.209, shatter)
        )
      )
    }
    body.updateMatrix()
    neck.rotation.set(
      -0.031 +
        0.032 * sin(time * 1.834) -
        0.012 * travel +
        0.092 * knock +
        0.182 * howl -
        0.129 * prep -
        0.136 * land +
        0.118 * kneel -
        0.188 * bow +
        0.021 * fall -
        0.113 * rear,
      0.063 * sin(time * 1.039) * (1 - travel) + side * (0.083 * slash - 0.149 * follow - 0.195 * knock),
      side * (0.119 * knock - 0.146 * kneel) + 0.027 * cos(time * 1.347)
    )
    jaw.rotation.x = -(
      0.437 +
      0.059 * sin(time * 2.043) +
      0.152 * travel +
      0.318 * leap +
      0.298 * howl +
      0.203 * rear +
      0.243 * slash +
      0.068 * land +
      0.179 * knock -
      (free ? 0.286 : 0.175 * bow)
    )
    if (!stone) jaw.rotation.x -= free ? 0.052 : 0.176
    if (shatter) {
      neck.rotation.x = mix(neck.rotation.x, 0.072, shatter)
      neck.rotation.y = mix(neck.rotation.y, -side * 0.184, shatter)
      neck.rotation.z = mix(neck.rotation.z, side * 0.089, shatter)
      jaw.rotation.x = mix(jaw.rotation.x, -0.891, shatter)
    }
    const expression = mask.morphTargetInfluences
    if (expression) {
      const blink = cast || shatter ? 0 : pulse(2.488, 2.561, 2.704, time % 4.107)
      expression[0] = shatter
      expression[1] = max(blink, fall, free ? 0.478 * bow : 0)
      expression[2] = free ? 1 : fall
      if (free) jaw.rotation.x = mix(jaw.rotation.x, -0.154 + 0.013 * breath, bow)
    }
    chin.rotation.x = -0.937 * jaw.rotation.x
    mouth.position.set(0, -0.276 + 0.303 * sin(jaw.rotation.x), -0.658 - 0.287 * cos(jaw.rotation.x))
    locks.rotation.x = 0.024 * sin(time * 2.84) - 0.035 * travel * cos(2 * stride) + 0.061 * land - 0.059 * leap
    locks.rotation.z = 0.022 * sin(time * 2.393) + side * (0.075 * follow + 0.052 * knock)
    plume.rotation.set(
      -0.122 -
        0.175 * sin(time * 1.83) +
        0.068 * travel * cos(2 * stride) -
        0.212 * prep +
        (stone ? 0.277 : 0.09) * rear -
        0.248 * low,
      0.49 * sin(time * 1.29 + 0.244) + 0.226 * sin(stride) * travel + side * (-0.752 * slash + 1.129 * follow),
      0.07 * sin(time * 2.1)
    )
    if (shatter) {
      plume.rotation.y = mix(plume.rotation.y, side * (0.415 + 0.073 * sin(time * 2.04)), shatter)
      plume.rotation.x = mix(plume.rotation.x, 0.118 + 0.087 * sin(time * 1.774), shatter)
    }
    fit.visible = !free
    bell.rotation.set(
      -0.02 * sin(time * 1.81) -
        0.069 * travel * sin(stride * 2 - 1.1) +
        0.058 * prep +
        0.146 * howl -
        0.095 * land -
        0.075 * leap +
        0.143 * low,
      0,
      (second ? 0.113 : 0) * side + 0.037 * sin(time * 1.776) + side * (0.082 * follow - 0.068 * knock)
    )
    if (shatter) {
      bell.rotation.x = mix(bell.rotation.x, 0.172, shatter)
      bell.rotation.z = mix(bell.rotation.z, side * 0.352, shatter)
    }
    const ropes = harness?.morphTargetInfluences
    if (ropes) {
      ropes[0] = sin(bell.rotation.z)
      ropes[1] = cos(bell.rotation.z) - 1
      ropes[2] = sin(bell.rotation.x)
      ropes[3] = cos(bell.rotation.x) - 1
      ropes[4] = ropes[0] * ropes[2]
    }
    clapper.rotation.x =
      0.136 * sin(time * 1.86 + 0.41) +
      travel * 0.182 * sin(2 * stride - 1.884) +
      0.323 * howl -
      0.382 * land +
      0.192 * knock +
      0.171 * low
    clapper.rotation.z = 0.089 * cos(time * 1.339) + side * (0.261 * follow - 0.191 * knock)
    if (fibres) fibres.wind.set(time * 2.29, 0.544 + 0.248 * travel + 0.36 * leap + 0.582 * howl + 0.098 * shatter)
    const focus = 0.196 + 0.091 * cos(time * 4.31) + 0.264 * prep + 0.419 * shatter
    state.set(
      sat(s.flash || 0),
      side < 0 ? focus : 0.032,
      side > 0 ? focus : 0.032,
      free ? -1 : (second ? 1.44 : 1.018) + howl * 2.41 + land * 1.145 + shatter * 0.842
    )
    const exposed = (s.exposed || 0) | (stomp && second && t > 0.66 && t < 0.941 ? (side < 0 ? 1 : 2) : 0)
    for (const l of legs) {
      const a = (gait + (l.front ? 0 : 0.51) + (l.d === 1 ? 0.5 : 0)) % 1
      const returning = a > 0.566
      const ret = returning ? (a - 0.566) / 0.434 : 0
      const push = travel * (returning ? mix(0.778, -0.778, smooth(0, 1, ret)) : (a / 0.566 - 0.5) * 1.556)
      const lift = travel * sin(PI * ret),
        main = l.d === side
      let fore = push,
        out = 0,
        y = 0.357 * lift,
        angle = -0.363 * lift
      if (l.front) {
        fore += -0.071 * prep - 0.494 * leap - 0.343 * rear - 0.194 * land - 0.442 * low
        y += 0.676 * leap + (main ? 1.66 : 1.494) * rear + 0.035 * howl
        angle += -0.339 * leap - 0.729 * rear
        if (main) {
          fore += -0.792 * follow - 0.108 * slash + 0.231 * prep
          out += l.d * (0.464 * slash - 0.566 * follow)
          y += 1.236 * slash + 0.129 * follow + 0.098 * prep
          angle += -0.572 * slash
        } else fore += 0.105 * follow
        if (act === 'stagger') out += l.d * (main ? 0.154 : 0.051) * kneel
      } else {
        y += 0.304 * leap
        fore += 0.425 * leap + 0.109 * land + 0.185 * low
        out += l.d * (0.061 * rear + 0.089 * low)
        angle += -0.134 * leap
      }
      if (shatter) {
        fore = mix(fore, l.front ? (main ? -1.016 : -0.803) : 0.431, shatter)
        out = mix(out, l.d * (l.front ? (main ? 0.268 : 0.098) : 0.121), shatter)
        y = mix(y, l.front && !main ? 1.295 : 0, shatter)
        angle = mix(angle, l.front && !main ? -0.474 : 0, shatter)
      }
      l.solve(
        body,
        fore,
        out,
        y,
        angle,
        s.broken || 0,
        s.cracked || 0,
        exposed,
        free,
        main && l.front ? shatter : 0
      )
    }
  }
  update({ time: 0, dt: 0, speed: 0, action: 'idle', t: 0 })
  return { root, update, left: legs[0].target, right: legs[1].target, bell, head: neck, mouth }
}

// 场景机关与敌方装备共用同一套合批、顶点材质及曲面造型工具。
export { Forge, build, beastMaterial, dye, loopAt }
