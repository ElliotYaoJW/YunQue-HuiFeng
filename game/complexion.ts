import * as T from 'three'

let relief: T.DataTexture | undefined

// 一块约 36 毫米的无缝皮肤。毛孔有内凹的孔壁和略高的边缘，细纹比斑点更浅、更长。
// 只在首次加载生成。用同一份法线、油脂与色泽数据生成 mipmap，移动时保留亚像素覆盖。
function dermis() {
  if (relief) return relief
  const n = 512,
    mask = n - 1
  const h = new Float32Array(n * n)
  const pigment = new Float32Array(n * n)
  let seed = 35275
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const sample = (x: number, y: number) => (y & mask) * n + (x & mask)
  const dot = (x: number, y: number, a: number, b: number, theta: number, depth: number, tint: number) => {
    const c = Math.cos(theta),
      s = Math.sin(theta)
    const d = Math.ceil(2.05 * Math.max(a, b))
    for (let j = Math.floor(y) - d; j <= y + d; j++) {
      for (let i = Math.floor(x) - d; i <= x + d; i++) {
        const px = ((i - x) * c + (j - y) * s) / a
        const py = ((j - y) * c - (i - x) * s) / b
        const r = px * px + py * py
        if (r > 4.22) continue
        const k = sample(i, j)
        const fade = Math.exp(-r)
        h[k] += depth * fade * (0.87 * r - 1)
        pigment[k] += tint * fade
      }
    }
  }
  for (let i = 0; i < 5250; i++) {
    const x = n * rand(),
      y = n * rand()
    const scale = 0.84 + Math.pow(rand(), 2) * 1.57
    const flow = 0.65 * Math.sin(y * 0.02454) + 0.24 * Math.cos(x * 0.0491)
    dot(
      x,
      y,
      scale,
      scale * (1.03 + 0.76 * rand()),
      flow + 0.72 * rand(),
      0.27 + 0.62 * rand(),
      -0.44 * scale
    )
    if (i % 3 === 0)
      dot(
        x + 1,
        y + 1.9,
        1.63 + rand() * 4.45,
        0.65 + rand() * 0.51,
        flow + 0.64,
        0.085 + 0.1 * rand(),
        -0.08
      )
    if (i % 4 === 0)
      dot(x - 1.8, y + 1, 2 + rand() * 7.2, 2 + rand() * 6.2, flow, 0.06, 0.66 * (rand() - 0.54))
  }
  const texels = new Uint8Array(n * n * 4)
  const byte = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v)))
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = sample(x, y),
        k = 4 * i
      texels[k] = byte(0.5 + 0.55 * (h[sample(x - 1, y)] - h[sample(x + 1, y)]) + 0.096 * (rand() - 0.5))
      texels[k + 1] = byte(0.5 + 0.55 * (h[sample(x, y - 1)] - h[sample(x, y + 1)]) + 0.096 * (rand() - 0.5))
      texels[k + 2] = byte(0.5 + 0.65 * h[i] + 0.18 * (rand() - 0.5))
      texels[k + 3] = byte(0.56 + 0.65 * pigment[i])
    }
  }
  relief = new T.DataTexture(texels, n, n)
  relief.wrapS = relief.wrapT = T.RepeatWrapping
  relief.generateMipmaps = true
  relief.minFilter = T.LinearMipmapLinearFilter
  relief.magFilter = T.LinearFilter
  relief.anisotropy = 4
  relief.needsUpdate = true
  return relief
}

const axes = 'varying vec3 vHeadRest, vHeadUp;\n'
const basis = `
#include <defaultnormal_vertex>
vHeadRest=position;
vec3 headUp=vec3(0.,1.,0.);
#ifdef USE_SKINNING
  headUp=mat3(skinMatrix)*headUp;
#endif
vHeadUp=normalize(normalMatrix*headUp);
`

const albedo = `
vec3 pRest=vec3(abs(vHeadRest.x),vHeadRest.yz);
float jaw=1.-smoothstep(1.55,1.595,pRest.y);
float side=smoothstep(.045-.021*jaw,.064-.017*jaw,pRest.x)
          *smoothstep(-.080-.007*jaw,-.035-.027*jaw,pRest.z);
float throat=(1.-smoothstep(1.496,1.534,pRest.y))*smoothstep(-.082,-.052,pRest.z);
float back=smoothstep(-.014,.036,pRest.z);
float sideMask=max(side,max(throat,back));
vec2 lateral=vec2(.681+clamp((pRest.z+.046)*.83,-.046,.049),
                  .622+clamp((1.602-pRest.y)*.64,-.024,.058));
vec3 frontTone=texture2D(map,vMapUv,-.57).rgb;
vec3 lateralTone=textureLod(map,lateral,2.7).rgb;
vec3 skin=mix(frontTone,lateralTone*vec3(.976,1.03,1.051),sideMask);
float front=1.-smoothstep(-.073,-.029,pRest.z);
float edge=smoothstep(.034,.068,pRest.x)*smoothstep(1.551,1.634,pRest.y);
float fringe=smoothstep(1.624,1.679,pRest.y)*smoothstep(-.02,.03,-pRest.z);
float cheek=exp(-dot((pRest.xy-vec2(.041,1.583))/vec2(.020,.016),
                    (pRest.xy-vec2(.041,1.583))/vec2(.020,.016)));
vec2 browPt=(pRest.xy-vec2(.032,1.623))/vec2(.024,.0064);
browPt.y-=.61*browPt.x;
float brow=exp(-dot(browPt,browPt))*front;
vec2 orbit=(pRest.xy-vec2(.032,1.6035))/vec2(.017,.0081);
orbit.y-=.31*orbit.x;
float socket=(1.-smoothstep(.47,1.69,dot(orbit,orbit)))*(1.-sideMask);
vec2 uvFace=vec2(vHeadRest.x+sign(vHeadRest.x)*smoothstep(.008,.042,pRest.x)*.72*max(.0,pRest.z+.061),pRest.y)*27.62;
vec4 pores=texture2D(uSkin,uvFace,-.43);
vec4 cells=texture2D(uSkin,mat2(.438,.162,-.162,.438)*uvFace-vec2(.34,.07),-.29);
float micro=pores.b-.5;
float mottling=pores.a-.52+.43*(cells.a-.52);
float eyeLid=socket*(1.-sideMask);
vec2 lips=vec2(pRest.x/.022,(pRest.y-1.5393)/.0094);
lips.y+=.14*lips.x;
float lipMask=(1.-smoothstep(.58,1.12,dot(lips,lips)))*front;
vec2 tip=vec2(pRest.x/.0114,(pRest.y-1.5721)/.0086);
vec2 ridge=vec2(pRest.x/.0069,(pRest.y-1.592)/.0229);
float noseMask=max(exp(-dot(tip,tip)),exp(-dot(ridge,ridge)))*(1.-smoothstep(-.087,-.067,pRest.z));
float zone=smoothstep(1.499,1.526,pRest.y)*(1.-.88*eyeLid)*(1.-.74*brow)*(1.-lipMask*.82);
float temples=mix(.25,1.,zone);
skin*=1.-.157*edge-.31*fringe;
skin*=mix(vec3(1.),vec3(1.032,.944,.938),cheek);
skin*=mix(vec3(1.),vec3(1.149,1.398,1.279),lipMask);
skin*=mix(vec3(1.),vec3(.984,.97,.965),noseMask);
vec2 nostril=(pRest.xy-vec2(.0094,1.564))/vec2(.0061,.0033);
skin+=vec3(.022,.011,.008)*exp(-dot(nostril,nostril))*front;
skin*=vec3(1.)+(vec3(.256,.278,.29)*micro+vec3(.152,.205,.228)*mottling)*temples;
// 保留眉毛的细线和侧光下的皮肤空隙，防止眉头成为一块死黑色。
float browLift=exp(-pow(abs((pRest.x-.022)/.019),2.));
skin+=vec3(.076,.051,.039)*brow*(.86+.39*micro+.69*browLift);
skin+=vec3(.022,.015,.009)*socket;
float underEye=exp(-dot((orbit+vec2(.0,.99))*vec2(1.4,3.6),(orbit+vec2(.0,.99))*vec2(1.4,3.6)));
skin*=vec3(1.)-front*underEye*vec3(.026,.05,.06);
float boneLine=1.5056+.50*(.067+pRest.z)+.096*max(0.,pRest.x-.027);
float below=1.-smoothstep(boneLine-.011,boneLine+.003,pRest.y);
below*=smoothstep(1.432,1.494,pRest.y)*(1.-smoothstep(.041,.062,pRest.z));
below*=smoothstep(-.082,-.056,pRest.z);
skin*=mix(vec3(1.),vec3(.891,.88,.831),below);
diffuseColor.rgb*=skin;
`

const poresNormal = `
#include <normal_fragment_maps>
vec3 baseSkinNormal=normal;
vec3 crossFace=cross(normal,vHeadUp);
crossFace*=inversesqrt(dot(crossFace,crossFace)+1.e-12);
vec3 vertical=cross(crossFace,normal);
vec2 bump=(pores.rg-.5)+.227*(cells.rg-.5);
float detailMix=.046+.377*zone+.09*noseMask;
float lipLine=vHeadRest.x*5864.+sin(vHeadRest.x*2479.+lips.y*2.)+lips.y*3.7*lips.x;
float glossFold=cos(lipLine)*.083*lipMask*(1.-smoothstep(.001,.002,length(fwidth(vHeadRest.xy))));
normal=normalize(normal+crossFace*(bump.x*detailMix+glossFold)+vertical*bump.y*detailMix);
`

const rough = `
#include <roughnessmap_fragment>
float forehead=smoothstep(1.622,1.640,pRest.y)*(1.-smoothstep(1.645,1.673,pRest.y))*(1.-edge);
roughnessFactor=.56-.074*forehead-.087*cheek+.087*brow+.067*eyeLid;
roughnessFactor=mix(roughnessFactor,.473,lipMask);
roughnessFactor=mix(roughnessFactor,.462,noseMask);
roughnessFactor=clamp(roughnessFactor-.198*zone*micro,.34,.83);
`

const scatter = `
vec3 eyeDir=normalize(vViewPosition);
float sideAngle=1.-clamp(abs(dot(baseSkinNormal,eyeDir)),0.,1.);
float hairEdge=smoothstep(.016,.056,pRest.x)*smoothstep(1.49,1.552,pRest.y);
float sunlight=pow(max(.0,dot(normal,normalize(vec3(-.94,.25,-.226)))),3.1);
float skylight=pow(max(.0,dot(normal,normalize(vec3(.94,.24,-.34)))),3.5);
vec3 edgeGlow=vec3(1.,.486,.228)*sunlight+vec3(.285,.421,.834)*skylight*.78;
vec3 backWarm=vec3(.12,.075,.052)*sideAngle*sideAngle;
float ridgeLight=pow(max(.0001,dot(normal,normalize(eyeDir+vec3(-.28,.59,.86)))),48.);
vec3 tight=vec3(1.,.887,.79)*ridgeLight*(.036+.085*noseMask+.081*cheek)*(.55+.45*zone);
vec3 scatter=diffuseColor.rgb*(vec3(.136,.137,.131)+backWarm);
vec3 mainFill=reflectedLight.directDiffuse+reflectedLight.indirectDiffuse;
vec3 spec=reflectedLight.directSpecular+reflectedLight.indirectSpecular;
float tightEdge=(.058+hairEdge*1.22)*(.062+sideAngle*sideAngle*1.46);
float ooze=1.-smoothstep(.04,.24,dot(mainFill,vec3(.25,.65,.1)));
// 逆光照到颌角、耳根时，较薄的部位留一线暖色。沿着面中线衰减，转至背面时消失。
float jawRim=smoothstep(.036,.057,pRest.x)*smoothstep(-.058,-.019,pRest.z);
jawRim*=exp(-pow(abs((pRest.y-boneLine-.014)/.024),2.));
float cheekLight=pow(max(.0,dot(normal,normalize(vec3(-.946,-.17,.063)))),3.);
float rimGate=smoothstep(-.031,.016,-pRest.z)*smoothstep(.03,.34,sideAngle);
vec3 edgeSkin=vec3(1.,.448,.197)*jawRim*(.027+.81*cheekLight)*rimGate*smoothstep(.18,.74,sideAngle);
float gate=cheek*(1.-below)*smoothstep(.03,.68,normal.z);
float bounce=pow(max(.0,dot(normal,normalize(eyeDir+vec3(-.69,.6,.37)))),7.);
edgeSkin+=vec3(.067,.053,.043)*gate*bounce*(1.+.5*micro);
// 颈侧受到傍晚逆光，逐渐过渡到衣领的接触阴影。
float neckRim=smoothstep(1.46,1.506,pRest.y)*(1.-smoothstep(1.522,1.553,pRest.y));
neckRim*=smoothstep(-.048,.024,pRest.z)*smoothstep(.21,.67,sideAngle);
edgeSkin+=vec3(.82,.455,.278)*neckRim*cheekLight;
spec*=vec3(1.)-vec3(.103,.21,.28)*noseMask;
// 眉弓挡住眼睑接收的侧逆光。阻挡只作用在偏斜的反光上，不压暗眼白。
float shield=1.-.92*eyeLid;
spec*=.24+.76*shield;
outgoingLight=mainFill+spec+scatter*(1.+ooze*.63)+tight*shield+edgeGlow*tightEdge*shield*(1.-.72*below)+edgeSkin;
#include <opaque_fragment>
`

// 睁眼时沿用原始眼妆。眨眼拉伸睑板时，混入眼窝上方的肤色，另算睫毛的投影。
// 睑板和眼周共用微表面与高光，眼皮顶端与眉骨衔接时不再出现两种光泽。
const lidShade = `
float corner=pRest.x*5610.;
float cover=smoothstep(86.,119.,corner)*(1.-smoothstep(242.,278.,corner));
float fold=smoothstep(.09,.47,lidV)*(1.-smoothstep(.67,1.,lidV));
vec2 upperUv=vMapUv+vec2(0.,-(.013+.006*lidV));
vec3 sampleTone=textureLod(map,upperUv,2.8).rgb;
vec3 bare=mix(vec3(.326,.151,.117),vec3(.469,.247,.202),fold);
bare=mix(bare,clamp(sampleTone,vec3(.22,.094,.072),vec3(.55,.33,.292)),.227);
bare*=1.+(.216*micro+.137*mottling);
bare*=1.-.136*exp(-pow(abs((lidV-.27)*14.),2.));
float blinkMix=cover*smoothstep(.045,.6,lowered)*smoothstep(.014,.32,lidV);
skin=mix(skin,bare,.987*blinkMix);
float eyeliner=smoothstep(.77+.07*lowered,.974,lidV);
skin=mix(skin,vec3(.033,.013,.011),(.66+.28*lowered)*cover*eyeliner);
`

export function skinFinish(mat: T.MeshStandardMaterial, blink?: { value: number }) {
  if (mat.map) mat.map.anisotropy = 8
  mat.color.setRGB(0.974, 1.011, 0.993)
  mat.roughness = 0.613
  mat.customProgramCacheKey = () => (blink ? 'lid-15' : 'skin-15')
  const relief = dermis()
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSkin = { value: relief }
    shader.vertexShader = axes + shader.vertexShader.replace('#include <defaultnormal_vertex>', basis)
    shader.fragmentShader =
      axes +
      'uniform sampler2D uSkin;\n' +
      shader.fragmentShader
        .replace('#include <map_fragment>', albedo)
        .replace('#include <roughnessmap_fragment>', rough)
        .replace('#include <normal_fragment_maps>', poresNormal)
        .replace('#include <opaque_fragment>', scatter)
    if (blink) {
      shader.uniforms.lowered = blink
      shader.vertexShader =
        'attribute float lidSpan; varying float lidV;\n' +
        shader.vertexShader
          .replace('#include <begin_vertex>', '#include <begin_vertex>\n lidV=lidSpan;')
          .replace('#include <morphtarget_vertex>', '#include <morphtarget_vertex>\n vHeadRest=transformed;')
      shader.fragmentShader =
        'uniform float lowered; varying float lidV;\n' +
        shader.fragmentShader.replace('diffuseColor.rgb*=skin;', lidShade + 'diffuseColor.rgb*=skin;')
    }
  }
}
