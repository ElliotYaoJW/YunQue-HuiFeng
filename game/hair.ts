import * as T from 'three'

const { sin, cos, PI, min, max } = Math
const TAU = PI * 2
const clamp = (v: number) => min(1, max(0, v))
const smooth = (v: number) => {
  v = clamp(v)
  return v * v * (3 - 2 * v)
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t

// 同一根发束的两侧有独立 UV 缝。沿等 U 的边求梳向，比逐三角形对屏幕求导更平滑。
// 蒙皮前只计算一次，残影和观物阁共用。切线跟随发带、鬓发和马尾的姿态移动。
export function strandField(g: T.BufferGeometry) {
  if (g.hasAttribute('strandFlow')) return
  const p = g.getAttribute('position'),
    uv = g.getAttribute('uv'),
    tri = g.index
  const out = new Float32Array(p.count * 3)
  if (!tri || !uv) throw Error('发束缺少拓扑或梳向')
  const link = (a: number, b: number) => {
    if (Math.abs(uv.getX(a) - uv.getX(b)) > 0.000001) return
    const dv = uv.getY(b) - uv.getY(a)
    if (Math.abs(dv) < 1e-7) return
    const x = p.getX(b) - p.getX(a),
      y = p.getY(b) - p.getY(a),
      z = p.getZ(b) - p.getZ(a)
    const k = Math.sign(dv) / Math.max(1e-9, Math.sqrt(x * x + y * y + z * z))
    out[3 * a] += k * x
    out[3 * b] += k * x
    out[3 * a + 1] += k * y
    out[3 * b + 1] += k * y
    out[3 * a + 2] += k * z
    out[3 * b + 2] += k * z
  }
  for (let i = 0; i < tri.count; i += 3) {
    const a = tri.getX(i),
      b = tri.getX(i + 1),
      c = tri.getX(i + 2)
    link(a, b)
    link(b, c)
    link(c, a)
  }
  const directions = new Int16Array(out.length)
  for (let i = 0; i < out.length; i += 3) {
    const len = Math.sqrt(out[i] ** 2 + out[i + 1] ** 2 + out[i + 2] ** 2)
    if (len < 1e-6) {
      directions[i + 1] = 32767
      continue
    }
    directions[i] = Math.round((out[i] * 32767) / len)
    directions[i + 1] = Math.round((out[i + 1] * 32767) / len)
    directions[i + 2] = Math.round((out[i + 2] * 32767) / len)
  }
  g.setAttribute('strandFlow', new T.BufferAttribute(directions, 3, true))
}

let groom: { color: T.DataTexture; normal: T.DataTexture } | undefined
let fibers: T.DataTexture | undefined

export function strayHair() {
  if (!fibers) {
    const w = 2048,
      h = 320,
      dense = w * 0.5,
      data = new Uint8Array(w * h * 4)
    let seed = 1731
    const rng = () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      return seed / 4294967296
    }
    for (let i = 0; i < 77; i++) {
      const start = dense * rng(),
        offset = rng() * TAU,
        bend = rng() * 32 - 16,
        width = 1.16 + 2.28 * rng(),
        color = 99 + 147 * rng()
      const tip = 0.64 + 0.36 * rng()
      for (let y = 0; y < h; y++) {
        const f = y / (h - 1)
        if (f > tip) break
        const x = start + bend * sin(f * 6.3 + offset) + 3.08 * sin(f * 12 + offset)
        const r = width * (0.35 + 0.65 * sin((PI * f) / tip)),
          a = smooth(f * 11) * smooth((tip - f) * 5.7)
        for (let j = Math.floor(x - r); j <= x + r; j++) {
          const k = (y * w + ((j + dense) % dense)) * 4,
            opacity = 187 * a * clamp((r + 0.5 - Math.abs(j - x)) * 0.85)
          if (data[k + 3] > opacity) continue
          data[k] = data[k + 1] = data[k + 2] = color
          data[k + 3] = opacity
        }
      }
    }
    // 中间区域给独立飞发。边缘用连续透明度表示，随后按缩小比例过滤。
    for (let y = 0; y < h; y++) {
      const v = y / (h - 1),
        taper = smooth(v / 0.185) * (1 - smooth((v - 0.51) / 0.49))
      for (let x = dense; x < w * 0.625; x++) {
        const k = (w * y + x) * 4,
          u = (x / w - 0.5625) / 0.05
        const alpha = 0.546 * Math.exp(-u * u * 18) + 0.108 * Math.exp(-u * u * 4.6)
        data[k] = data[k + 1] = data[k + 2] = 221
        data[k + 3] = 255 * alpha * taper
      }
    }
    // 发际线从额角的细绒发逐级增密，让每根发丝保留不同的生长高度。
    const strands = Float32Array.from({ length: w }, () => rng())
    for (let y = 0; y < h; y++)
      for (let x = w * 0.625; x < w; x++) {
        const k = (w * y + x) * 4,
          f = y / (h - 1),
          u = (x / w - 0.625) / 0.375
        const u0 = x + 1.85 * sin(f * 6 + u * 38) + 1.65 * sin(f * 3 + u * 110)
        const q = Math.floor(u0),
          a = strands[(q + w) % w],
          b = strands[(q + w + 1) % w]
        const strand = mix(a, b, u0 - q)
        const edge = 0.132 - 0.153 * strand + 0.03 * sin(u * 47) + 0.026 * sin(u * 26)
        const opacity =
          smooth((f - edge) / 0.51) * smooth((1 - f) / 0.18) * smooth(u * 20) * smooth((1 - u) * 20)
        data[k] = data[k + 1] = data[k + 2] = 141 + 113 * strand
        data[k + 3] = opacity * 255
      }
    fibers = new T.DataTexture(data, w, h)
    fibers.wrapS = T.RepeatWrapping
    fibers.generateMipmaps = true
    fibers.minFilter = T.LinearMipmapLinearFilter
    fibers.magFilter = T.LinearFilter
    fibers.anisotropy = 4
    fibers.needsUpdate = true
  }
  return fibers
}

// 沿发束 UV 生成不同粗细的发丝、结绺和高光切线。头发与残影共享纹理。
export function softHairHighlights(material: T.MeshStandardMaterial) {
  // 用发束外轮廓控制受光范围，局部切线控制高光方向。薄发片双面都能接到透射光。
  const veil = material.name === 'Fibers'
  if (veil) {
    // 色彩仍按正常透明度叠加。单独在离屏缓冲的透明通道累积发丝透光率，
    // 从而让景深识别位于远景之前、且没有写入深度的散发。
    material.blending = T.CustomBlending
    material.blendSrc = T.SrcAlphaFactor
    material.blendDst = T.OneMinusSrcAlphaFactor
    material.blendSrcAlpha = T.ZeroFactor
    material.blendDstAlpha = T.OneMinusSrcAlphaFactor
  }
  material.customProgramCacheKey = () => 'silk-hair-15-' + Number(veil)
  material.onBeforeCompile = (shader) => {
    const varying = 'varying vec3 vHairHull; varying vec3 vHairRoot; varying vec3 vStrand;\n'
    shader.vertexShader =
      'attribute vec3 strandFlow;\n' +
      varying +
      shader.vertexShader.replace(
        '#include <defaultnormal_vertex>',
        `
      #include <defaultnormal_vertex>
      vHairRoot=position;
      vec3 shell=(position-vec3(0.,1.622,.004))*vec3(1.,.68,.83);
      float tailWeight=smoothstep(.092,.138,position.z);
      float upper=smoothstep(1.614,1.731,position.y);
      float centerZ=.254+.04*smoothstep(.0,.24,1.5-position.y);
      vec3 lock=vec3(position.x-.009+.024*smoothstep(.0,.19,1.61-position.y),
                  max(-.025,position.y-1.711)*upper,
                  (position.z-centerZ)*(1.-upper)+(position.z-.195)*upper);
      vec3 hull=mix(shell,lock,tailWeight);
      #ifdef USE_SKINNING
        hull=mat3(skinMatrix)*hull;
        vStrand=normalize(normalMatrix*mat3(skinMatrix)*strandFlow);
      #else
        vStrand=normalize(normalMatrix*strandFlow);
      #endif
      vHairHull=normalMatrix*hull;`
      )
    shader.fragmentShader =
      varying +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec3 V=normalize(vViewPosition);
      vec3 bulk=vHairHull*inversesqrt(dot(vHairHull,vHairHull)+1e-12);
      vec3 layer=max(vec3(0.),outgoingLight);
      #ifdef USE_MAP
        vec3 D=vStrand;
        D*=inversesqrt(dot(D,D)+1e-30);
        float exposure=clamp(.41+dot(normal,bulk)*.62,.14,1.);
        float gloss=texture2D(map,vMapUv,-.32).r;
        float variation=mix(.047,1.54,pow(max(.001,gloss),3.28));
        float outer=1.-clamp(dot(V,bulk),0.,1.);
        vec3 N=normalize(bulk+.15*normal);
        vec3 key=normalize(vec3(-.33,.82,.56));
        vec3 amberL=normalize(vec3(-.78,.53,-.61));
        vec3 blueL=normalize(vec3(.75,.53,-.56));
        vec3 H=normalize(V+key);
        vec3 G=normalize(V+amberL);
        vec3 C=normalize(V+blueL);
        float shake=.182*(gloss-.538);
        float f=dot(D,H)+shake;
        float g=dot(D,G)-shake;
        float h=dot(D,C)+shake;
        float satin=pow(max(.00001,1.-f*f),57.)*max(0.,dot(N,key));
        float gold=pow(max(.00001,1.-g*g),54.);
        float blue=pow(max(.00001,1.-h*h),38.);
        // 鳞片倾角让表层镜面峰和穿入发丝后的色散峰略微错开。
        float transmitted=exp(-16.*(g+.181)*(g+.181));
        float secondary=exp(-23.*(f-.135)*(f-.135))*max(0.,dot(N,key));
        float face=smoothstep(.033,.067,-vHairRoot.z)*(1.-smoothstep(1.602,1.676,vHairRoot.y));
        // 将鬓发到发旋的反光压到同一层次，避免两种梳向交会处出现一排硬边。
        float knot=smoothstep(1.645,1.717,vHairRoot.y)*smoothstep(-.01,.048,vHairRoot.z)*(1.-smoothstep(.086,.129,vHairRoot.z));
        float warmArea=smoothstep(-.195,.81,dot(bulk,amberL));
        float coldArea=smoothstep(-.11,.81,dot(bulk,blueL));
        float tight=smoothstep(.36,.986,outer);
        float brightness=mix(1.,.63,smoothstep(1.94,4.1,vViewPosition.z));
        float body=(.29+.71*exposure)*variation*brightness*(1.-.65*face);
        float warm=(.033+.802*gold+.156*transmitted)*warmArea*(.371+4.62*tight);
        float cool=(.035+.489*blue)*coldArea*(.57+2.63*tight);
        float halo=smoothstep(.56,.94,bulk.x)*face*outer*outer;
        float loose=smoothstep(.15,.96,outer)*smoothstep(.048,.084,abs(vHairRoot.x))*face;
        vec3 silk=vec3(.89,.91,.987)*(satin*.12+secondary*.066)+vec3(1.,.672,.441)*warm+vec3(.564,.627,.874)*cool;
        silk+=vec3(.82,.479,.231)*halo*(.28+.78*gold+.62*transmitted);
        ${
          veil
            ? `
        // 单根飞发在边光下透亮。靠皮肤的碎发保持底色，避免额前泛白。
        float solo=smoothstep(.508,.515,vMapUv.x)*(1.-smoothstep(.612,.619,vMapUv.x));
        float strayLit=.95*pow(max(.001,outer),3.)+.05;
        vec3 transmit=vec3(1.,.555,.31)*warmArea+vec3(.42,.62,1.)*coldArea;
        layer=layer*.42+diffuseColor.rgb*.52+silk*body*(1.85-.47*knot)+solo*strayLit*transmit*.173;
        layer+=vec3(1.,.664,.454)*(.135*halo+.042*loose)*(.31+.69*solo);
        `
            : `
        layer=layer*(.593-.17*knot)+diffuseColor.rgb*.418+silk*body*(1.-.42*knot);
        `
        }
        // 位于发髻与耳后的短逆光，在靠近头部轮廓处沿实际发丝散开。
        float ear=smoothstep(.05,.087,abs(vHairRoot.x))*smoothstep(-.03,.018,vHairRoot.z);
        ear*=smoothstep(1.51,1.616,vHairRoot.y)*(1.-smoothstep(.071,.164,vHairRoot.z));
        layer+=vec3(.593,.293,.156)*ear*warmArea*outer*(.117+.392*gold+.23*transmitted)*gloss;
      #endif
      float bright=max(max(layer.x,layer.y),layer.z);
      outgoingLight=layer/(1.+bright*.51);
      #include <opaque_fragment>
      ${veil ? '' : 'gl_FragColor.a = 0.;'}`
      )
  }
}

export function hairMaterial(source: T.MeshStandardMaterial) {
  if (!groom) {
    const w = 1792,
      h = 256,
      N = w * h
    const grey = new Uint8Array(N * 4),
      tangent = new Uint8Array(N * 4)
    let seed = 5071
    const rng = () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      return seed / 4294967296
    }
    const fibers = Array.from({ length: w }, () => rng())
    const hue = new Float32Array(w)
    for (let j = 0; j < h; j++) {
      const y = (j * TAU) / h
      for (let i = 0; i < w; i++) {
        const x = (i * TAU) / w
        const bend = 3.12 * sin(y + x * 13) + 2.67 * cos(y * 2 + x * 4) + 0.62 * sin(y * 5 + x * 22)
        const u = i + bend,
          a = Math.floor(u)
        const f = mix(fibers[(a + w) % w], fibers[(a + w + 1) % w], u - a)
        hue[i] =
          0.322 +
          0.25 * f +
          0.731 * f * f +
          0.118 * sin(x * 51 + y) +
          0.067 * sin(x * 84 - y * 2) +
          0.121 * cos(x * 14 - y) +
          0.098 * rng()
      }
      for (let i = 0; i < w; i++) {
        const idx = (j * w + i) * 4
        grey[idx] = grey[idx + 1] = grey[idx + 2] = min(255, hue[i] * 219)
        grey[idx + 3] = 255
        const slope = 0.56 * (hue[(i + w - 1) % w] - hue[(i + 1) % w])
        tangent[idx] = 127.5 + 127.5 * slope
        tangent[idx + 1] = 128
        tangent[idx + 2] = 255 - 48 * slope * slope
        tangent[idx + 3] = min(255, 16 + 230 * hue[i] ** 1.7)
      }
    }
    const tex = (d: Uint8Array) => {
      const m = new T.DataTexture(d, w, h)
      m.wrapS = m.wrapT = T.RepeatWrapping
      m.generateMipmaps = true
      m.minFilter = T.LinearMipmapLinearFilter
      m.magFilter = T.LinearFilter
      m.anisotropy = 4
      m.needsUpdate = true
      return m
    }
    groom = { color: tex(grey), normal: tex(tangent) }
  }
  const hair = new T.MeshPhysicalMaterial({
    vertexColors: true,
    map: groom.color,
    normalMap: groom.normal,
    roughness: 0.57,
    metalness: 0.018,
    anisotropy: 0.39,
    specularIntensity: 0.42,
    specularIntensityMap: groom.normal,
    side: T.DoubleSide,
    envMapIntensity: 0.57,
  })
  hair.name = source.name
  hair.color.multiplyScalar(1.83)
  softHairHighlights(hair)
  return hair
}
