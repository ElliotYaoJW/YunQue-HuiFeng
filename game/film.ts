import * as T from 'three'
import atmosphere from './sky.jpg'
import { V, clamp } from './core'
const vertexShader = `varying vec2 vUv;
void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}`
const pre = `
varying vec2 vUv;
uniform sampler2D uInput;
uniform vec2 stepXY;
uniform float first;
void main(){
  vec2 d=stepXY;
  vec3 c=texture2D(uInput,vUv).rgb*.20;
  c+=texture2D(uInput,vUv+d).rgb*.12+texture2D(uInput,vUv-d).rgb*.12;
  c+=texture2D(uInput,vUv+vec2(d.x,-d.y)).rgb*.12+texture2D(uInput,vUv+vec2(-d.x,d.y)).rgb*.12;
  c+=texture2D(uInput,vUv+vec2(d.x*2.,0.)).rgb*.08+texture2D(uInput,vUv-vec2(d.x*2.,0.)).rgb*.08;
  c+=texture2D(uInput,vUv+vec2(0.,d.y*2.)).rgb*.08+texture2D(uInput,vUv-vec2(0.,d.y*2.)).rgb*.08;
  float l=max(max(c.r,c.g),c.b);
  if(first>.5)c*=smoothstep(.62,2.7,l);
  gl_FragColor=vec4(min(vec3(9.),c),1.);
}`
// 从深度重建观察空间位置，排除远处场景与天空，接触阴影只影响相近表面。
const combine = `
varying vec2 vUv;
uniform sampler2D imageMap,depthMap,glow1,glow2,glow3,glow4;
uniform vec2 stepXY,ray;
uniform float viewNear,viewFar,focus,blur,show,flash,shadows,style,grain;
uniform vec3 weights;
float depth(vec2 p){float z=texture2D(depthMap,p).r; return viewNear*viewFar/(viewFar-z*(viewFar-viewNear));}
vec3 pos(vec2 p){return vec3((p*2.-1.)*ray,-1.)*depth(p);}
float rand(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711,.005837))));}
float occlusion(vec2 p,vec3 a,vec3 n,float r){
 vec3 b=pos(p)-a;float dl=dot(b,b);
 return max(0., dot(n,b)*inversesqrt(dl+.000001)-.14)*max(0.,1.-sqrt(dl)/r);
}
float ao(vec2 p,vec3 a,float seed){
 vec3 dx1=pos(p+vec2(stepXY.x,0))-a,dx2=a-pos(p-vec2(stepXY.x,0));
 vec3 dy1=pos(p+vec2(0,stepXY.y))-a,dy2=a-pos(p-vec2(0,stepXY.y));
 vec3 n=cross(abs(dx1.z)<abs(dx2.z)?dx1:dx2,abs(dy1.z)<abs(dy2.z)?dy1:dy2);
 n=n*inversesqrt(dot(n,n)+1.e-18);
 float radius=mix(.48,.24,show);
 vec2 extent=radius/(ray*max(.3,-a.z)*2.);
 float occ=0.;
 float theta=seed*6.283;
 vec2 v=vec2(cos(theta),sin(theta));
 for(int i=0;i<16;i++){
   float weight=(float(i)+.73)/16.;
   vec2 s=v*extent*(.027+weight*weight);
   occ+=occlusion(p+s,a,n,radius);
   v=mat2(-.73737,.67549,-.67549,-.73737)*v;
 }
 return clamp(1.-occ*.174,.30,1.);
}
vec3 filmic(vec3 c){
 vec3 v=max(vec3(0.),c-.008);
 return v*(2.51*v+.03)/(v*(2.43*v+.59)+.14);
}
void main(){
 vec2 p=vUv;
 vec3 pt=pos(p);
 float z=-pt.z,seed=rand(gl_FragCoord.xy);
 float contact=z<35.?ao(p,pt,seed):1.;
 vec4 sampleColor=texture2D(imageMap,p);
 vec3 original=sampleColor.rgb;
 // 发丝边缘的深度可能来自远处的天空，不能按背景散焦半径直接扩散。
 // 透明度记录实际的透光率，也包括多重采样中未覆盖的样本。
 float fiber=1.-smoothstep(.48,.99,sampleColor.a);
 vec3 col=original;
 float coc=max(0.,(z-focus-.48)/max(.001,z))*blur;
 if(coc>.11){
   vec2 s=vec2(0.,1.);
   float mass=1.;
   for(int i=0;i<16;i++){
    s=mat2(-.73737,.67549,-.67549,-.73737)*s;
    vec2 coord=p+s*stepXY*sqrt((float(i)+.7)/16.)*coc;
    float ok=smoothstep(focus,focus+.5,depth(coord));
    vec4 other=texture2D(imageMap,coord);
    ok*=smoothstep(.12,.98,other.a);
    col+=other.rgb*ok;
    mass+=ok;
   }
   col/=mass;
 }
 vec3 soft=(texture2D(imageMap,p+vec2(0.,stepXY.y)).rgb+texture2D(imageMap,p-vec2(0.,stepXY.y)).rgb+
           texture2D(imageMap,p+vec2(stepXY.x,0.)).rgb+texture2D(imageMap,p-vec2(stepXY.x,0.)).rgb)*.25;
 float edge=abs(dot(original-soft,vec3(.22,.65,.13)));
 if(coc<.5)col=mix(col,soft,clamp(edge*.72,0.,.46)-.088);
 if(show<.5 && fiber>.0){
   vec3 stable=mix(original,soft,clamp(edge*.7+.12,.18,.49));
   col=mix(col,stable,fiber);
 }
 if(show>.5 && coc<.5){
   vec2 quarter=.45*stepXY;
   vec3 fine=(texture2D(imageMap,p+quarter).rgb+texture2D(imageMap,p-quarter).rgb+
    texture2D(imageMap,p+vec2(quarter.x,-quarter.y)).rgb+texture2D(imageMap,p+vec2(-quarter.x,quarter.y)).rgb)*.25;
   col=mix(original,fine,.47);
 }
 vec3 bloom=.22*texture2D(glow1,p).rgb+.32*texture2D(glow2,p).rgb+.35*texture2D(glow3,p).rgb+.31*texture2D(glow4,p).rgb;
 col=max(vec3(0.),col)*mix(1.,contact,shadows);
 col+=bloom*(.196+.095*flash);
 float l=dot(col,vec3(.213,.715,.072));
 vec3 split=mix(vec3(.91,.99,1.14),vec3(1.065,1.007,.933),smoothstep(.07,.67,l));
 col=col*split*weights;
 col=mix(vec3(l),col,.916);
 col=filmic(col*.864);
 col=pow(max(vec3(0.),col),vec3(1.092,1.092,1.045));
 col=col*.992+vec3(.006,.009,.014);
 vec2 q=p-.5;
 col*=1.-(.69+style*.3)*pow(dot(q,q),1.46);
 col+=vec3((seed-.5)*grain*.008);
 gl_FragColor=vec4(clamp(col,0.,1.),1.);
 #include <colorspace_fragment>
}`
export class Film {
  bokeh = true
  fine = false
  target: T.WebGLRenderTarget
  levels: T.WebGLRenderTarget[] = []
  quad: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  pass: T.ShaderMaterial
  grade: T.ShaderMaterial
  w = 0
  h = 0
  use: boolean
  constructor(public gl: T.WebGLRenderer) {
    this.use = gl.extensions.has('EXT_color_buffer_float')
    const target = (this.target = new T.WebGLRenderTarget(1, 1, {
      type: T.HalfFloatType,
      depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
      samples: 2,
    }))
    for (let n = 0; n < 4; n++)
      this.levels.push(new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false }))
    this.pass = new T.ShaderMaterial({
      vertexShader,
      fragmentShader: pre,
      depthTest: false,
      depthWrite: false,
      uniforms: { uInput: { value: null }, first: { value: 0 }, stepXY: { value: new T.Vector2() } },
    })
    this.grade = new T.ShaderMaterial({
      vertexShader,
      fragmentShader: combine,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        imageMap: { value: target.texture },
        depthMap: { value: target.depthTexture },
        stepXY: { value: new T.Vector2() },
        ray: { value: new T.Vector2() },
        focus: { value: 5 },
        viewNear: { value: 0 },
        viewFar: { value: 0 },
        glow1: { value: this.levels[0].texture },
        glow2: { value: this.levels[1].texture },
        glow3: { value: this.levels[2].texture },
        glow4: { value: this.levels[3].texture },
        shadows: { value: 1 },
        blur: { value: 0 },
        show: { value: 0 },
        flash: { value: 0 },
        style: { value: 0 },
        grain: { value: 0.62 },
        weights: { value: new V(1, 1, 1) },
      },
    })
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), this.pass)
    this.quad.frustumCulled = false
  }
  render(
    scene: T.Scene,
    camera: T.PerspectiveCamera,
    focus: number,
    blur: number,
    flash: number,
    show = false,
    style = 0
  ) {
    const gl = this.gl
    if (!this.use) {
      gl.render(scene, camera)
      return
    }
    const sw = gl.domElement.width,
      sh = gl.domElement.height
    // 单体鉴赏保留更高采样率，令细发与刺绣在中景同样连续。
    const scale = show
      ? clamp(2870 / Math.max(sw, sh), 1, 2)
      : this.fine
        ? clamp(2640 / Math.max(sw, sh), 1, 1.5)
        : 1
    const w = Math.round(sw * scale),
      h = Math.round(sh * scale)
    if (w !== this.w || h !== this.h) {
      this.w = w
      this.h = h
      this.target.setSize(w, h)
      this.levels.forEach((rt, i) => rt.setSize(Math.ceil(w / 2 ** (i + 1)), Math.ceil(h / 2 ** (i + 1))))
    }
    gl.setRenderTarget(this.target)
    gl.render(scene, camera)
    let src = this.target
    this.quad.material = this.pass
    for (const [i, rt] of this.levels.entries()) {
      this.pass.uniforms.uInput.value = src.texture
      this.pass.uniforms.first.value = i === 0 ? 1 : 0
      this.pass.uniforms.stepXY.value.set(0.94 / src.width, 0.94 / src.height)
      gl.setRenderTarget(rt)
      gl.render(this.quad, this.camera)
      src = rt
    }
    const u = this.grade.uniforms
    u.stepXY.value.set(1 / w, 1 / h)
    u.focus.value = focus
    u.blur.value = this.bokeh ? (blur * h) / 900 : 0
    u.viewNear.value = camera.near
    u.viewFar.value = camera.far
    const a = Math.tan((camera.fov * Math.PI) / 360)
    u.ray.value.set(a * camera.aspect, a)
    u.flash.value = clamp(flash)
    u.show.value = show ? 1 : 0
    u.style.value = style
    u.weights.value.set(
      show ? 0.88 : style ? 0.98 : 1.02,
      show ? 0.88 : style ? 0.954 : 1,
      show ? 0.9 : style ? 1.02 : 0.98
    )
    this.quad.material = this.grade
    gl.setRenderTarget(null)
    gl.render(this.quad, this.camera)
  }
}
export function skyLight(scene: T.Scene) {
  const env = new T.TextureLoader().load(atmosphere)
  env.colorSpace = T.SRGBColorSpace
  env.mapping = T.EquirectangularReflectionMapping
  scene.environment = env
  scene.environmentIntensity = 0.35
  return env
}
