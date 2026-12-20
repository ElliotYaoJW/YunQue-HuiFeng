import * as T from 'three'
import { PI, V, clamp } from './core'
const { cos, sin, pow } = Math
const rand = (n: number) => Math.abs((Math.sin(n * 4264.23 + 39) * 42442.37) % 1)
const vert = `varying vec2 v; void main(){v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`
const shade = `varying vec2 v;
uniform float t,glow;
uniform vec3 lightColor;
float hash(float p){return fract(sin(p*432.118)*733.51);}
void main(){
 float s=v.x,m=v.y;
 float core=exp(-pow(abs(m-.66)*18.,1.8));
 float seam=exp(-abs(m-.22)*78.);
 float grain=.74+.26*sin(m*147.+s*11.+sin(m*100.-s*8.));
 float width=smoothstep(0.,.58,m)*(1.-smoothstep(.58,1.,m));
 float wisps=pow(max(0.,sin(m*82.+sin(s*21.)+cos(s*12.+t*6.))),8.)*smoothstep(.0,1.,m);
 float a=sin(s*3.14159)*(.63*core+.44*seam+width*.52*grain+.46*wisps);
 vec3 color=mix(lightColor,vec3(1.,1.,.84),core*.76);
 gl_FragColor=vec4(color*glow,a);
}`
function ribbon(path: T.Curve<T.Vector3>, size: number, tint: number) {
  const geo = new T.BufferGeometry(),
    pos = [],
    uv = [],
    idx = []
  for (let i = 0; i <= 100; i++) {
    const s = i / 100,
      t = path.getPoint(s)
    const normal = path
      .getTangent(s)
      .cross(new V(0.86, 0.1, 0.33))
      .normalize()
    const width = Math.pow(Math.max(0.0001, sin(s * PI)), 0.63) * size
    const a = t.clone().addScaledVector(normal, -width),
      b = t.clone().addScaledVector(normal, width)
    pos.push(...a.toArray(), ...b.toArray())
    uv.push(s, 0, s, 1)
    const j = 2 * i
    if (i < 100) idx.push(j, j + 1, j + 2, j + 2, j + 1, j + 3)
  }
  geo.setIndex(idx)
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  const mat = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    depthWrite: false,
    uniforms: { lightColor: { value: new T.Color(tint) }, glow: { value: 2 }, t: { value: 0 } },
    vertexShader: vert,
    fragmentShader: shade,
  })
  const o = new T.Mesh(geo, mat)
  o.renderOrder = 13
  return o
}
// 让砂尘随冲击波贴着地面铺开。粒子由时间和种子确定，回拖进度时仍在同一位置。
function plume() {
  const material = new T.ShaderMaterial({
    depthWrite: false,
    transparent: true,
    uniforms: { age: { value: 0 } },
    vertexShader: `
    uniform float age;
    varying vec2 uv0;
    varying float strength,seed;
    float rand(float p){return fract(sin(p*271.442+3.22)*376.851);}
    void main(){
     float n=float(gl_InstanceID);
     float a=rand(n)*6.283185,b=rand(n+.9),s=rand(n+.2);
     float t=clamp(age*1.18-b*.19,0.,1.);
     float k=.22+pow(t,.68)*(2.12+2.42*s);
     vec3 p=vec3(k*cos(a),.061+t*(.12+.48*b),k*sin(a));
     vec4 view=modelViewMatrix*vec4(p,1.);
     vec2 q=position.xy;
     view.xy+=q*vec2(1.48,.68)*(.38+t*1.8)*(.44+s);
     uv0=uv;n+=.1;seed=n;
     strength=sin(t*3.14159)*(.13+.085*s);
     gl_Position=projectionMatrix*view;
    }`,
    fragmentShader: `
    varying vec2 uv0;
    varying float strength,seed;
    float hash(vec2 p){return fract(sin(dot(p,vec2(43.27,158.92)))*3722.662);}
    float noise(vec2 p){
     vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
     return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
       mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
    }
    void main(){
     vec2 q=uv0-.5;float r=dot(q,q)*4.;
     if(r>=1.)discard;
     vec2 p=q*4.+seed;
     float v=.52*noise(p)+.32*noise(p*2.8)+.16*noise(p*6.4);
     vec3 hue=mix(vec3(.35,.25,.19),vec3(1.65,1.19,.88),v);
     gl_FragColor=vec4(hue,strength*(1.-r)*(1.-r)*smoothstep(.16,.65,v));
    }`,
  })
  const m = new T.InstancedMesh(new T.PlaneGeometry(), material, 91)
  m.frustumCulled = false
  m.renderOrder = 3
  return m
}
// 接触点只亮出一粒白核。细光丝沿剑尖出射，与铜片分开计时。
function glint() {
  const o = new T.Mesh(
    new T.PlaneGeometry(),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { amp: { value: 1 }, age: { value: 0 } },
      vertexShader: `varying vec2 v;void main(){
     v=uv-.5;
     vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);
     p.xy+=position.xy*1.82;
     gl_Position=projectionMatrix*p;
   }`,
      fragmentShader: `uniform float amp,age;varying vec2 v;
   void main(){
    float r=length(v);
    if(r>.5)discard;
    float a=atan(v.y,v.x)+.05*age;
    float streak=pow(abs(cos(a*4.+.61)),112.)*exp(-r*9.);
    streak+=pow(abs(cos(a*10.+2.23)),354.)*exp(-r*13.);
    float core=exp(-r*34.);
    vec3 col=vec3(1.,.7,.25)*(exp(-r*10.)*.70+streak*5.)+vec3(1.,.93,.8)*core*18.;
    gl_FragColor=vec4(col*amp*(1.-smoothstep(.3,.5,r)),1.);
   }`,
    })
  )
  o.renderOrder = 16
  o.frustumCulled = false
  return o
}
// 特写中的剑气由数条有厚度、有方向的空间曲线和沿切线剥离的亮屑构成。
export class Crescent {
  root = new T.Group()
  ribbons: T.Mesh<T.BufferGeometry, T.ShaderMaterial>[] = []
  cloud = plume()
  spark = glint()
  shards: T.InstancedMesh
  leaves: T.InstancedMesh
  embers: T.InstancedMesh
  dust: T.InstancedMesh
  temp = new T.Object3D()
  constructor(scene: T.Object3D) {
    scene.add(this.root)
    this.root.visible = false
    this.root.add(this.cloud, this.spark)
    for (let j = 0; j < 6; j++) {
      const a = j < 3 ? 1 : -1,
        shift = j % 3
      const pts =
        a === 1
          ? [
              [-0.21, -1.05, 4.07],
              [0.19, -0.96, 2.64],
              [0.29, -0.64, 1.36],
              [0.31, -0.31, 0.57],
              [0, 0, 0],
            ]
          : [
              [-0.56, 0.05, 2.84],
              [-0.38, 0.43, 1.57],
              [-0.08, 0.36, 0.79],
              [0.06, 0.14, 0.21],
              [0, 0, 0],
            ]
      const p = new T.CatmullRomCurve3(
        pts.map(
          ([x, y, z], i) => new V(x + shift * 0.11, y + (i === 4 ? 0 : shift * 0.071 * (shift === 1 ? 1 : -1)), z)
        )
      )
      const m = ribbon(p, shift ? 0.015 : a === 1 ? 0.159 : 0.056, shift === 2 ? 0xffedbf : 0x2adfc6)
      this.root.add(m)
      this.ribbons.push(m)
    }
    this.shards = new T.InstancedMesh(
      new T.DodecahedronGeometry(1, 0),
      new T.MeshStandardMaterial({ flatShading: true, metalness: 0.62, roughness: 0.43, side: T.DoubleSide }),
      76
    )
    this.leaves = new T.InstancedMesh(
      new T.CircleGeometry(1, 9, 0, 2.36),
      new T.MeshStandardMaterial({ color: 0xffae2c, emissive: 0x723500, side: T.DoubleSide }),
      113
    )
    this.embers = new T.InstancedMesh(
      new T.OctahedronGeometry(1),
      new T.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
      380
    )
    this.dust = new T.InstancedMesh(
      new T.OctahedronGeometry(1),
      new T.MeshStandardMaterial({ color: 0x6d655e, roughness: 1, flatShading: true }),
      80
    )
    for (const m of [this.shards, this.leaves, this.embers, this.dust]) {
      m.frustumCulled = false
      this.root.add(m)
    }
    for (let i = 0; i < 380; i++) {
      this.embers.setColorAt(i, new T.Color(i % 4 ? 0xffb646 : 0xfff7c4).multiplyScalar(2.6 + rand(i + 37) * 3.6))
      if (i < 76) this.shards.setColorAt(i, new T.Color(i % 4 ? 0x6d4b34 : 0xe9a750))
    }
  }
  pose(contact: V, p: number, modelTime: number, full = true) {
    this.root.position.copy(contact)
    this.root.visible = p > 0.025
    const strength = clamp(p * 5) * clamp((1 - p) * 3)
    this.cloud.position.y = -contact.y
    this.cloud.material.uniforms.age.value = p
    this.spark.position.set(0.28, 0.012, 0.1)
    this.spark.material.uniforms.age.value = p
    this.spark.material.uniforms.amp.value =
      (full ? 0.76 : 0.27) * clamp(p * 18) * clamp((0.86 - p) * 3) * (1.84 - p)
    const m = this.temp,
      life = p * 0.39
    for (let n = 0; n < 380; n++) {
      const theta = rand(n + 0.51) * 2 * PI,
        u = rand(n + 9),
        v = rand(n + 0.3),
        power = 0.4 + u * 1.5
      const dir = new V(v - 0.13, sin(theta) * 1.1, -cos(theta) - 0.24).normalize()
      const r = power * life * (n < 44 ? 3.2 : 7.9)
      m.position.copy(dir).multiplyScalar(r)
      m.position.y -= p * p * (n < 44 ? 0.14 : 0.92)
      m.quaternion.setFromUnitVectors(new V(0, 0, 1), dir)
      const scale = (0.003 + v * 0.01) * strength
      m.scale.set(scale, scale, ((n < 32 ? 0.39 : 0.065) * u + 0.009) * strength)
      m.updateMatrix()
      this.embers.setMatrixAt(n, m.matrix)
      if (n < 76) {
        m.position.copy(dir).multiplyScalar(power * life * 4.46)
        m.position.z -= life * 1.55
        m.position.y += life * (1 - u) - p * p * 0.92
        m.rotation.set(n * 4 + p * 6, theta * 2 + p * 9, v + p * 8)
        const s = (0.009 + pow(v, 2) * 0.086) * strength
        m.scale.set(s, s * 0.73, s * 1.36)
        m.updateMatrix()
        this.shards.setMatrixAt(n, m.matrix)
      }
      if (n < 80) {
        const k = p * 3.68 * (0.41 + u)
        m.position.set(
          k * cos(theta),
          0.019 + Math.max(0, sin(p * PI) * pow(v, 2) * 0.68) - contact.y,
          sin(theta) * k
        )
        m.rotation.set(0, theta, v + p * 5)
        m.scale.setScalar((0.014 + 0.045 * u) * strength)
        m.updateMatrix()
        this.dust.setMatrixAt(n, m.matrix)
      }
      if (n < 113) {
        const k = 1.6 + u * 5 + p * 2.37
        m.position.set(k * cos(theta), 0.12 + pow(v, 2) * 5.3 + sin(p * PI) * u * 0.54 - contact.y, k * sin(theta))
        m.rotation.set(v * 12 + p * 4, u * 8 + p * 9, n + p * 6.6)
        m.scale.setScalar((0.03 + 0.042 * rand(n)) * strength * clamp((3.05 - m.position.x) / 1.2))
        m.updateMatrix()
        this.leaves.setMatrixAt(n, m.matrix)
      }
    }
    for (const mesh of [this.embers, this.shards, this.leaves, this.dust]) mesh.instanceMatrix.needsUpdate = true
    for (const [i, o] of this.ribbons.entries()) {
      o.material.uniforms.glow.value = (i % 3 ? 1.7 : 2.86) * strength
      o.material.uniforms.t.value = modelTime
      o.position.z = 0.5 * (p - 0.38)
      o.position.y = (p - 0.38) * 0.31
    }
  }
}
