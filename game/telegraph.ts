import * as T from 'three'
import { PI, clamp, footprint, type Enemy } from './core'

// 橙色弧线表示可格挡的正面招式，赤红整圈表示压顶。内圈在刀爪落下时与外圈重合。
const vertexShader = `
varying vec2 groundPoint;
void main(){
  groundPoint=position.xy;
  vec4 world=modelMatrix*vec4(position,1.);
  if(world.x<-2. && world.z<-76. && world.z>-150.){
     world.y=.069+max(0.,min(6.,min((-world.z-78.)*.375,(148.+world.z)*.375)));
  }
  gl_Position=projectionMatrix*viewMatrix*world;
}`
const fragmentShader = `
uniform float radius,aperture,travel,extent,progress,beat,mode,pulse;
varying vec2 groundPoint;
float line(float value,float w){
  float aa=clamp(.65*fwidth(value),.004,.11);
  return 1.-smoothstep(w-aa,w+aa,abs(value));
}
void main(){
  vec2 q=groundPoint-vec2(0.,travel);
  float d=length(q), a=abs(atan(q.x,q.y));
  float span=radius-d, outside=max(-span,(a-aperture)*d);
  float inFront=1.-smoothstep(.0,.04,outside);
  float quake=step(1.5,mode)*step(mode,2.5);
  float wave=step(2.5,mode);
  vec3 hot=mix(vec3(1.55,.385,.049),vec3(1.65,.033,.009),quake);
  hot=mix(hot,vec3(1.45,.55,.095),wave);
  float marker=abs(fract(a*20.3718)-.5);
  float key=abs(fract(a*2.54648)-.5);
  float ticks=(1.-smoothstep(.019,.065,marker))*(1.-smoothstep(.09,.31,abs(span-.23)));
  float wedge=1.-step(.004,abs(span-.36)+.44*key-.065);
  float edge=line(span,.028)+.74*line(span-.126,.009)+ticks+.95*wedge;
  if(aperture<3.14)edge+=line((aperture-a)*d,.026);
  float trail=radius*(.25+.75*progress);
  float rush=line(d-trail,.023)+.18*exp(-abs(d-trail)*8.);
  float corona=step(.18,d)*(1.-smoothstep(.0,.42,abs(span-.121)));
  float aura=.082+.053*progress+.11*quake+.06*sin(d*5.-beat*8.)*wave+.088*corona;
  vec3 light=mix(hot,vec3(2.6,1.39,.52),clamp(.58*edge+.7*rush+.6*pulse,0.,1.));
  float alpha=clamp(aura+.51*edge+.50*rush+.094*pulse,0.,.91)*inFront;
  if(mode<.5&&travel>.012){
     float offset=groundPoint.y;
     float inLane=step(0.,offset)*step(offset,travel)*step(abs(q.x),extent);
     float border=line(abs(q.x)-extent+.046,.039);
     float chevron=line(fract((offset+.74*abs(q.x)-beat*2.)*.64)-.5,.035);
     alpha=max(alpha,min(1.,inLane*(.134+.48*border+.36*chevron)));
  }
  if(alpha<.01)discard;
  gl_FragColor=vec4(light,alpha);
  #include <colorspace_fragment>
}`
const modeOf: Record<string, number> = { pounce: 0, sweep: 1, crush: 2, wave: 3, fire: 4 }
export function prepareWarning(e: Enemy) {
  const group = new T.Group()
  const { range, angle } = footprint(e)
  const mode = modeOf[e.state]
  const radius = mode === 3 ? 2.88 : mode === 4 ? 1.1 : range
  const travel = mode === 0 ? e.wind : 0
  const uniforms = {
    radius: { value: radius },
    aperture: { value: mode >= 2 ? PI : angle },
    extent: { value: e.radius + 0.34 },
    beat: { value: 0 },
    mode: { value: mode },
    travel: { value: travel },
    progress: { value: 0 },
    pulse: { value: 0 },
  }
  const mat = new T.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  })
  const width = 2 * radius + 0.29
  const geom = new T.PlaneGeometry(width, width + travel, 12, 20)
  geom.translate(0, travel * 0.5, 0)
  const disk = new T.Mesh(geom, mat)
  disk.rotation.x = -PI / 2
  disk.renderOrder = 3
  group.add(disk)
  group.name = e.state
  return group
}
export function warningFrame(group: T.Group, e: Enemy, window: number) {
  const mat = (group.children[0] as T.Mesh<T.BufferGeometry, T.ShaderMaterial>).material
  const u = mat.uniforms
  u.beat.value = e.timer
  u.progress.value = clamp(e.timed / 0.65)
  u.travel.value = e.state === 'pounce' ? e.wind * clamp((0.65 - e.timed) / 0.32, 0, 0.29 / 0.32) : 0
  const toHit = (0.65 - e.timed) * e.duration
  u.pulse.value = toHit < 0.158 * window ? 1 : clamp(1 - (toHit - 0.158 * window) * 15)
  group.position.copy(e.pos)
  group.position.y += 0.069
  group.rotation.y = e.yaw
}
