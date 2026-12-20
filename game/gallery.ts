import * as T from 'three'
import { Shuttle } from './shuttle'
import type { World } from './render'
import { PI, V } from './core'
import { createHero } from './hero'
import { createBeast, createBell } from './beast'
import { shade, soleShadows } from './fx'
type Subject = 'sword' | 'beast' | 'bell'
export class Gallery {
  scene = new T.Scene()
  cam = new T.PerspectiveCamera(33, 1, 0.035, 75)
  turn = 0
  lift = 0.13
  dist = 3.6
  focus = 0.95
  target = 'sword' as Subject
  auto = false
  paused = false
  broken = 0
  pose = 'idle'
  t = 0
  age = 0
  prev = 0
  viewA = 0
  rate = 1
  frameStep = false
  private shuttle?: Shuttle
  private previewSpeed = 0
  private track = new V()
  groundTravel = { value: new T.Vector2() }
  private stageCenter = { value: new T.Vector2() }
  private rig = new T.Group()
  hero!: Awaited<ReturnType<typeof createHero>>
  beast!: Awaited<ReturnType<typeof createBeast>>
  bell!: T.Group
  shadow = shade()
  soles = soleShadows(this.scene)
  floor: T.Mesh
  lastMode = 'sword'
  ready = false
  constructor(public world: World) {
    this.scene.environment = world.env
    this.scene.environmentIntensity = 0.51
    this.scene.fog = null
    this.scene.background = new T.Color(0x606a7c)
    const light = (color: number, strength: number, x: number, y: number, z: number) => {
      const lamp = new T.DirectionalLight(color, strength)
      lamp.position.set(x, y, z)
      this.scene.add(lamp)
      return lamp
    }
    const main = light(0xffe1c8, 2.44, 4, 4, -4)
    // 用同一平移量移动主光和灯光目标，折返全程保持入射方向与阴影精度。
    this.rig.add(main, main.target)
    this.scene.add(this.rig)
    light(0xffcd9e, 5.18, 2, 2.6, 3)
    light(0xc6dcff, 1.86, -4, 1.6, 1.2)
    light(0xeddad2, 0.71, -1, 1.8, -4)
    this.scene.add(new T.HemisphereLight(0xc4d9ff, 0x988f93, 0.88))
    main.castShadow = true
    main.shadow.mapSize.set(2048, 2048)
    main.shadow.camera.near = 0.25
    main.shadow.camera.far = 18
    main.shadow.camera.left = main.shadow.camera.bottom = -4.4
    main.shadow.camera.right = main.shadow.camera.top = 4.4
    main.shadow.bias = -0.00028
    main.shadow.normalBias = 0.006
    main.shadow.radius = 2.25
    const floor = (this.floor = new T.Mesh(
      new T.PlaneGeometry(160, 160),
      new T.MeshStandardMaterial({ color: 0x666778, roughness: 0.73 })
    ))
    floor.rotation.x = -PI / 2
    floor.position.y = -0.019
    floor.receiveShadow = true
    this.scene.add(floor, this.shadow)
    // 柔和的无缝影棚在不同观察角度共享同一条明度曲线，不让地平线穿过人物的脸。
    const backdrop = `vec3 backdrop(vec3 dir){
     float h=smoothstep(-.33,.58,dir.y);
     return mix(vec3(.187,.198,.242),vec3(.066,.071,.101),h)+
       vec3(.016,.012,.011)*smoothstep(.2,.94,abs(dir.x));
   }`
    ;(floor.material as T.MeshStandardMaterial).onBeforeCompile = (shader) => {
      shader.vertexShader =
        'varying vec3 floorPos;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          '#include <project_vertex>\n floorPos=(modelMatrix*vec4(transformed,1.)).xyz;'
        )
      shader.uniforms.groundTravel = this.groundTravel
      shader.uniforms.stageCenter = this.stageCenter
      shader.fragmentShader =
        'uniform vec2 groundTravel,stageCenter;varying vec3 floorPos;\n' +
        backdrop +
        '\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
       float footDistance=length(floorPos.xz-stageCenter);
       if(groundTravel.y>.001){
          // 纹样与游戏根运动同速后移，定格能看清鞋跟着地和脚尖离地。
          vec2 uv=floorPos.xz-vec2(0.,groundTravel.x);
          float lane=abs(uv.x);
          float deck=1.-smoothstep(1.07,1.13,lane);
          float stepLine=smoothstep(.491,.5,abs(fract(uv.y+.5)-.5));
          float tick=1.-smoothstep(.008,.023,abs(fract(uv.y*4.+.5)-.5));
          float bar=1.-smoothstep(.00,.015,abs(lane-.745));
          float trim=1.-smoothstep(.695,.725,lane);
          vec3 detail=vec3(.010,.006,.016)*deck-vec3(.037,.028,.034)*stepLine*deck
           +vec3(.136,.086,.029)*(bar+tick*(1.-trim)*step(lane,.863));
          outgoingLight+=detail*groundTravel.y*(1.-smoothstep(1.4,3.17,footDistance));
       }
       outgoingLight=mix(outgoingLight,backdrop(normalize(floorPos-cameraPosition)),smoothstep(1.7,10.,footDistance));
       #include <opaque_fragment>`
        )
    }
    const sphere = new T.Mesh(
      new T.SphereGeometry(47, 48, 48),
      new T.ShaderMaterial({
        side: T.BackSide,
        depthWrite: false,
        vertexShader: `varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:
          backdrop +
          `varying vec3 p;void main(){gl_FragColor=vec4(backdrop(normalize(p-cameraPosition)),1.0);}`,
      })
    )
    this.scene.add(sphere)
  }
  async build() {
    if (this.ready) return
    this.hero = await createHero()
    this.beast = await createBeast(false)
    this.bell = createBell()
    this.scene.add(this.hero.root, this.beast.root, this.bell)
    this.bell.position.y = 2.1
    this.ready = true
  }
  switch(to: Subject) {
    this.shuttle = undefined
    this.hero.root.position.set(0, 0, 0)
    this.hero.root.rotation.y = 0
    this.target = to
    const h = to === 'sword',
      b = to === 'beast'
    this.hero.root.visible = h
    this.beast.root.visible = b
    this.bell.visible = !b && !h
    this.turn = h ? 0.46 : b ? -0.98 : 0.38
    this.lift = h ? 0.07 : 0.13
    this.dist = h ? 4.13 : b ? 12.3 : 4.89
    this.focus = h ? 0.94 : b ? 2.72 : 1.12
    this.shadow.position.set(0, 0.012, 0)
    this.shadow.scale.setScalar(h ? 2.6 : b ? 9.75 : 4.42)
    this.broken = 0
    this.t = this.age = 0
    this.pose = 'idle'
    this.auto = false
    this.paused = false
    this.viewA = 0
    this.rate = 1
    this.frameStep = false
    this.groundTravel.value.set(0, 0)
    this.track.set(0, 0, 0)
    this.previewSpeed = 0
  }
  closeup() {
    const h = this.target === 'sword',
      b = this.target === 'beast'
    this.viewA = this.viewA ? 0 : 1
    this.dist = this.viewA ? (h ? 1.31 : b ? 5.58 : 2.44) : h ? 4.13 : b ? 12.3 : 4.89
    this.focus = this.viewA ? (h ? 1.567 : b ? 2.43 : 1.19) : h ? 0.91 : b ? 2.45 : 1.12
    this.lift = this.viewA ? (h ? -0.033 : 0.043) : h ? 0.07 : 0.18
    this.turn = h ? 0.568 : b ? 0.83 : 0.41
  }
  sideways() {
    this.auto = this.paused = false
    this.age = 0
    this.viewA = 0
    this.turn = PI * 0.5
    this.lift = 0.047
    this.focus = 0.928
    this.dist = 4.07
    this.pose = this.pose === 'walk' ? 'run' : 'walk'
  }
  turnaround() {
    if (this.pose === 'shuttle') {
      this.pose = 'idle'
      this.paused = false
      this.age = 0
      return
    }
    this.sideways()
    this.shuttle = new Shuttle()
    this.turn = PI * 0.42
    this.pose = 'shuttle'
  }
  draw(dt: number) {
    const move = this.frameStep ? 1 / 60 : this.paused ? 0 : dt * this.rate
    this.frameStep = false
    this.t += move
    this.age += move
    const shuttle = this.pose === 'shuttle' ? this.shuttle : undefined
    if (shuttle) shuttle.advance(move)
    else if (this.shuttle) this.shuttle = undefined
    const straight = this.target === 'sword' && (this.pose === 'walk' || this.pose === 'run')
    const fresh = !straight || this.previewSpeed === 0
    // 侧看时沿用探索的加速和收步节奏。台面纹样和脚底锁点共用同一段位移，
    // 不移动角色与摄影机，也不反复触发归鞘。定格与单帧沿用上面的动作时钟。
    if (straight) {
      const fast = this.pose === 'run'
      const desired = fast ? 5.28 : 1.62
      const amount = move * (fast ? 18 : 11)
      const step = Math.max(-amount, Math.min(amount, desired - this.previewSpeed))
      this.track.z -= (this.previewSpeed + 0.5 * step) * move
      this.previewSpeed += step
    } else this.previewSpeed = 0
    if (shuttle) this.track.z = 0
    const pace = shuttle?.speed ?? this.previewSpeed
    const ground = this.groundTravel.value
    ground.x = -this.track.z % 100
    ground.y +=
      (Number((!!shuttle || pace > 0) && this.target === 'sword') - ground.y) * (1 - Math.exp(-move * 12))
    if (shuttle) this.rig.position.copy(shuttle.position)
    else this.rig.position.set(0, 0, 0)
    this.stageCenter.value.set(this.rig.position.x, this.rig.position.z)
    if (this.auto) this.turn += dt * 0.32
    const h = this.target === 'sword',
      b = this.target === 'beast'
    const camera = this.cam
    camera.fov = h && this.viewA ? 19.75 : 33
    // 侧看动作时把整只鞋留在工具栏上方。近景、自由推镜与大尺寸窗口保留原有比例。
    const room = h && !this.viewA && this.dist > 3.5 ? Math.max(0, Math.min(1, (870 - innerHeight) / 570)) : 0
    const d = this.dist * (1 + room * 0.068),
      angle = this.turn,
      co = Math.cos(this.lift)
    const focus = new V(0, this.focus - 0.123 * room, b && this.viewA ? -1.76 : 0)
    if (h) {
      const root = this.hero.root
      root.rotation.y = shuttle?.yaw ?? 0
      if (shuttle) root.position.copy(shuttle.position)
      else root.position.set(0, 0, 0)
      this.shadow.position.set(root.position.x, 0.012, root.position.z)
      focus.add(root.position)
    }
    camera.position
      .set(d * co * Math.sin(angle), d * Math.sin(this.lift), -d * co * Math.cos(angle))
      .add(focus)
    camera.lookAt(focus)
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    const t = this.pose === 'idle' ? 0 : (this.age * 0.58) % 1
    // 定格期间只重绘视角。骨骼解算和落脚矫正不应反复应用到同一帧。
    if (h && (!this.paused || move > 0))
      this.hero.update({
        calm: true,
        sheathed: !!shuttle || this.pose === 'walk' || this.pose === 'run',
        snapSheath: shuttle?.fresh ?? fresh,
        trackPosition: straight ? this.track : undefined,
        moveZ: pace > 0 ? -1 : 0,
        turnAhead: shuttle?.turnAhead ?? 0,
        time: this.t,
        dt: move,
        speed: pace,
        action: shuttle ? (pace > 0.01 ? 'run' : 'idle') : this.pose === 'walk' ? 'run' : this.pose,
        t: this.pose === 'shatter' ? 0.46 : t,
        bell: true,
        tassel: true,
        power: 3,
      })
    if (shuttle && move > 0) shuttle.fresh = false
    this.soles(this.hero.feet, h)
    if (b)
      this.beast.update({
        time: this.t,
        dt: move,
        speed: this.pose === 'run' ? 5 : 0,
        action: this.pose,
        t,
        broken: this.broken,
        cracked: this.broken ? 0 : 2,
        side: 'left',
        shatter: this.pose === 'pounce' ? 0.6 : 0,
      } as any)
    this.world.film.render(this.scene, this.cam, d + 0.25, 0, 0, true, 0.35)
  }
}
