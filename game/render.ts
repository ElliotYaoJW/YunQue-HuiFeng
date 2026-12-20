import * as T from 'three'
import { P, V, face, delta, fwd, dist, clamp, PI, floor, type Enemy, type Effect, type Kind } from './core'
import { createCity } from './city'
import { createHero } from './hero'
import { createBeast } from './beast'
import { makeProps } from './world'
import { makeKite, makeLantern, makeSmith } from './opponents'
import { Effects, shade, soleShadows } from './fx'
import { Journey } from './journey'
import { tells } from './combat'
import { Film, skyLight } from './film'
import { createDummy } from './range'
import { Moment } from './moment'
import { direct, actorPose } from './director'
type Skin = {
  root: T.Group
  update: (e: Enemy, t: number, d: number) => void
  shadow: ReturnType<typeof shade>
  arm?: (e: Enemy) => V
}
type Avatar = Awaited<ReturnType<typeof createHero>>
type Beast = Awaited<ReturnType<typeof createBeast>>
export type Graphic = 'low' | 'high' | 'auto'
const { sin, cos } = Math
import { footing } from './footing'
import { Between } from './between'
export class World {
  between = new Between()
  moment: Moment
  mainBoss!: Beast
  seenBreak = 0
  bladeIn = false
  armedUntil = 0
  denseParticles = true
  film: Film
  env: T.Texture
  rim = new T.DirectionalLight(0xffdfaf, 1.3)
  scene = new T.Scene()
  cam = new T.PerspectiveCamera(55, 1, 0.062, 800)
  gl: T.WebGLRenderer
  city!: ReturnType<typeof createCity>
  fx: Effects
  hero!: Avatar
  shadow = shade()
  soles = soleShadows(this.scene)
  props!: (g: Journey, dt: number, eye: V) => void
  skins = new Map<Enemy, Skin>()
  pools: Record<Kind, Skin[]> = { lion: [], boss: [], shade: [], lantern: [], kite: [], smith: [], post: [] }
  echo!: Avatar
  echoT = 0
  echoStrength = 1
  pitch = 0.24
  radius = 5.1
  camDist = 5.1
  camHeight = 0
  orbit = 0
  echoMat = new T.MeshStandardMaterial({
    color: 0x0d805e,
    emissive: 0x64e7cc,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  crossing = { pos: P(), yaw: 0, length: 0 }
  echoPhase = 0
  bossCrouch = 0
  cameraAim = new V()
  lastD = 0
  lastG?: Journey
  lastState = ''
  modelClock = 0
  quality: Graphic = 'auto'
  qualityFactor = 1
  fps = 0
  frames = 0
  elapsed = 0
  adaptAge = 0
  frameMs = 0
  warm = ''
  constructor(canvas: HTMLCanvasElement) {
    const gl = (this.gl = new T.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
      preserveDrawingBuffer: false,
    }))
    gl.toneMapping = T.ACESFilmicToneMapping
    gl.toneMappingExposure = 1.1
    gl.shadowMap.enabled = true
    gl.shadowMap.type = T.PCFShadowMap
    this.scene.add(this.shadow)
    this.fx = new Effects(this.scene)
    this.film = new Film(gl)
    this.env = skyLight(this.scene)
    this.scene.add(this.rim, this.rim.target)
    this.moment = new Moment(this)
    this.resize()
  }
  setQuality(q: Graphic) {
    this.quality = q
    this.qualityFactor = q === 'low' ? 0.68 : 1
    this.film.fine = q === 'high'
    this.syncQuality()
    this.adaptAge = 0
    this.resize()
  }
  syncQuality() {
    const effects = this.quality === 'high' || (this.quality === 'auto' && this.qualityFactor >= 0.7)
    this.gl.shadowMap.enabled = effects
    this.fx.rich = effects && this.denseParticles
  }
  inspectMode = false
  inspect(value: boolean) {
    if (this.inspectMode === value) return
    this.inspectMode = value
    this.resize()
  }
  resize() {
    const w = window.innerWidth,
      h = window.innerHeight
    this.cam.aspect = w / h
    this.cam.updateProjectionMatrix()
    const max = this.quality === 'high' || this.inspectMode ? 2560 : 1920
    // 桌面边栏里的小画布也要看清眼睫、鬓发和细剑刃。先多采样再交给浏览器缩放。
    const minimum = this.inspectMode
      ? 1800
      : this.quality === 'high'
        ? 1600
        : this.quality === 'auto' && this.qualityFactor > 0.85
          ? 1160
          : 0
    const ratio =
      Math.min(Math.max(devicePixelRatio, minimum / w), max / w, max / h, this.inspectMode ? 2 : 1.6) *
      (this.inspectMode ? 1 : this.qualityFactor)
    this.gl.setPixelRatio(ratio)
    this.gl.setSize(w, h, false)
  }
  measure(dt: number) {
    this.frames++
    this.elapsed += dt
    this.adaptAge += dt
    if (this.elapsed < 1.25) return
    this.fps = this.frames / this.elapsed
    this.elapsed = 0
    this.frames = 0
    if (this.quality !== 'auto' || this.adaptAge < 3.5) return
    if (this.fps < 47 && this.qualityFactor > 0.6) {
      this.qualityFactor = Math.max(0.6, this.qualityFactor - 0.15)
      this.adaptAge = 0
      this.resize()
      this.syncQuality()
    } else if (this.fps > 59 && this.qualityFactor < 0.94 && this.adaptAge > 8) {
      this.qualityFactor = Math.min(1, this.qualityFactor + 0.08)
      this.adaptAge = 0
      this.resize()
      this.syncQuality()
    }
  }
  // 先向驱动提交即将看见的着色器，利用制作居民、道具和骨架的时间完成编译。
  // 预热可见区域时，保留原场景的灯光与后期渲染目标，以命中同一个程序缓存。
  private prime(objects: T.Object3D, includeHidden = false) {
    const { gl, film, cam, scene } = this
    const projected = includeHidden ? objects : new T.Group()
    if (!includeHidden) projected.traverse = (visit) => objects.traverseVisible(visit)
    const prev = gl.getRenderTarget()
    if (this.quality !== 'low' && film.use) gl.setRenderTarget(film.target)
    try {
      gl.compile(projected, cam, scene)
    } finally {
      gl.setRenderTarget(prev)
    }
  }
  prepare() {
    const { gl } = this
    const mode = this.quality + (gl.shadowMap.enabled ? '+' : '-')
    if (this.warm === mode) return
    this.prime(this.scene, true)
    this.warm = mode
  }
  // 帧命令入队不等于已经呈现。第一帧完成再放开键鼠，避免首次点按被启动时的长帧吞掉。
  async firstFrame() {
    const api = this.gl.getContext()
    if (!('fenceSync' in api)) return
    const fence = api.fenceSync(api.SYNC_GPU_COMMANDS_COMPLETE, 0)
    if (!fence) return
    api.flush()
    const limit = performance.now() + 420
    try {
      while (api.clientWaitSync(fence, 0, 0) === api.TIMEOUT_EXPIRED && performance.now() < limit) {
        await new Promise<void>((done) => requestAnimationFrame(() => done()))
      }
    } finally {
      api.deleteSync(fence)
    }
  }
  async build(status: (msg: string) => Promise<void>) {
    // 下载、解压和纹理解码与古城装配重叠。模型失败由下方 await loading 抛给加载界面。
    let ready = false
    const loading = createHero().then((hero) => {
      ready = true
      return hero
    })
    void loading.catch(() => {})
    await status('铺设云海与飞檐')
    this.city = createCity(this.scene)
    await status('点亮街巷与钟楼')
    if (this.env.image) this.prime(this.scene, true)
    // 网络较慢时先造街巷，不让整座古城等待一个角色下载。
    const furnishings = () => makeProps(this.scene, (group) => this.prime(group, true))
    const heroFirst = ready
    if (!heroFirst) {
      // 下载角色时先渲染一次入城方向，提前创建阴影和后期程序。保持真实相机与角色状态不变。
      if (this.env.image) {
        const eye = this.cam.clone()
        eye.position.set(0, 2.3, 4.12)
        eye.lookAt(0, 1.1, -1.3)
        this.city.update(0, 0, P(0, 0), false, this.gl.shadowMap.enabled && this.film.use)
        if (this.quality === 'low') this.gl.render(this.scene, eye)
        else this.film.render(this.scene, eye, 4.5, 0, 0)
      }
      this.props = await furnishings()
      this.prime(this.scene)
    }
    this.hero = await loading
    this.scene.add(this.hero.root)
    this.prime(this.hero.root)
    if (heroFirst) this.props = await furnishings()
    await status('校准剑锋与步法')
    this.echo = await createHero()
    this.echoMat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
       float edge=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
       outgoingLight*=.39+edge*edge*3.45;
       #include <opaque_fragment>`
      )
    }
    this.echo.root.traverse((m) => {
      if (m instanceof T.Mesh) {
        m.castShadow = m.receiveShadow = false
        m.material = this.echoMat
      }
    })
    this.scene.add(this.echo.root)
    this.echo.root.visible = false
    const add = (kind: Kind, root: T.Group, update: Skin['update'], arm?: Skin['arm']) => {
      const shadow = shade()
      this.scene.add(root, shadow)
      root.visible = shadow.visible = false
      this.pools[kind].push({ root, update, shadow, arm })
    }
    await status('装配守兽与机关')
    for (const kind of ['boss', 'lion', 'lion'] as const) {
      const b = await createBeast(kind === 'lion')
      if (kind === 'boss') this.mainBoss = b
      add(
        kind,
        b.root,
        (e, t, d) => {
          const clip = this.lastG?.scene
          if (kind === 'boss' && clip?.id === 'release') {
            b.update({
              time: t,
              dt: d,
              speed: 0,
              action: 'bow',
              t: 0.71,
              broken: 3,
              free: clip.age > 1.18,
              side: e.side === 1 ? 'left' : 'right',
            })
            return
          }
          if (kind === 'boss' && clip?.id === 'guardian') {
            b.update({
              time: t,
              dt: d,
              speed: 0,
              action: clip.age < 2.68 ? 'idle' : 'wave',
              t: clamp((clip.age - 2.68) / 3.8),
              broken: 0,
              phase: 1,
              side: 'left',
            })
            return
          }
          const opening = e.exposed
          b.update({
            time: t,
            dt: d,
            speed: e.speed,
            action: e.state,
            t: e.timed,
            broken: e.broken,
            side: (e.broken || e.state === 'stagger' ? e.side : e.glow) === 1 ? 'left' : 'right',
            phase: e.phase,
            flash: clamp(e.flash * (this.fx.flare ? (kind === 'boss' ? 3.34 : 6.81) : 1.15)),
            cracked: e.armor < e.amax * 0.45 ? e.side : 0,
            exposed: opening ? e.side : 0,
          })
        },
        (e) => (e.side === 1 ? b.left : b.right).getWorldPosition(new V())
      )
    }
    for (const kind of ['kite', 'kite', 'lantern', 'lantern', 'smith'] as const) {
      const c = kind === 'kite' ? makeKite() : kind === 'lantern' ? makeLantern() : makeSmith()
      add(kind, c.root, c.update)
    }
    const dummy = createDummy()
    add('post', dummy.root, dummy.update)
    const mirror = await createHero()
    mirror.root.traverse((m) => {
      if (m instanceof T.Mesh) {
        m.material = m.material.clone()
        m.material.color.multiply(new T.Color(0x6789b2))
        m.material.emissive.setHex(0x143c49)
        m.material.transparent = true
        m.material.opacity = 0.88
      }
    })
    add('shade', mirror.root, (e, t, d) =>
      mirror.update({
        time: t,
        dt: d,
        speed: e.speed,
        t: tells[e.state]
          ? e.timed < 0.65
            ? (e.timed * 0.42) / 0.65
            : 0.42 + ((e.timed - 0.65) * 0.58) / 0.35
          : e.timed,
        action: tells[e.state] ? e.imitate : e.state,
      })
    )
    this.prepare()
    await status('云开，山门已近')
  }
  effect(e: Effect, g: Journey) {
    if (e.what === 'contact' && e.source && e.source.kind === 'boss') {
      const rig = this.skins.get(e.source)
      if (rig?.arm) {
        const p = rig.arm(e.source)
        if (dist(g.pos, p) < 4.4) e.at = p
      }
    }
    if (e.what === 'perfect' || e.what === 'echo' || e.what === 'ultimate') {
      this.echo.root.position.copy(e.at!)
      this.echo.root.rotation.y = g.yaw
      this.echoT = e.what === 'perfect' ? 1.17 : e.what === 'echo' ? 0.48 : 1.08
      if (e.what === 'ultimate') {
        this.crossing.pos.copy(e.at!)
        this.crossing.yaw = g.yaw
        this.crossing.length = g.auto ? Math.min(5.1, dist(g.pos, g.auto.pos)) : 2.7
      }
    }
    this.fx.event(e, g)
    if (
      e.what === 'contact' &&
      e.style === 'break' &&
      e.source?.kind === 'boss' &&
      !(this.seenBreak & e.source.side)
    ) {
      this.seenBreak |= e.source.side
      this.moment.start(e.source.side)
    }
    if (e.at && (e.what === 'quake' || (e.what === 'contact' && e.style === 'break')))
      (this.city as any).impact?.(e.at, e.what === 'quake' ? 1 : 0.82)
  }
  camera(g: Journey, dt: number, snap: boolean, body: ReturnType<Between['player']> = g) {
    const lock = g.focus?.alive ? this.between.opponent(g.focus) : null
    const at = body.pos.clone(),
      big = lock?.kind === 'boss'
    const l = 1 - Math.exp(-dt * 8),
      d = lock ? dist(body.pos, lock.pos) : 0
    if (lock) {
      const yaw = face(body.pos, lock.pos)
      const limit = dt * (d < 3 ? 4.8 : 7)
      g.camYaw += clamp(delta(g.camYaw, yaw) * (1 - Math.exp(-dt * 11)), -limit, limit)
    }
    const lowered = Number(big && (lock?.state === 'stagger' || lock?.state === 'bow'))
    this.bossCrouch = snap ? lowered : this.bossCrouch + (lowered - this.bossCrouch) * l
    const ideal = big ? 1.85 + clamp((d - 4) / 21) * 0.55 : lock ? 1.28 : 1.53
    this.camHeight = snap ? ideal : this.camHeight + (ideal - this.camHeight) * l
    at.y += this.camHeight + body.air * 0.32
    const right = fwd(g.camYaw - PI / 2),
      forward = fwd(g.camYaw)
    at.addScaledVector(right, big ? 0.88 : 0.38)
    const pitch = clamp(this.pitch + (big ? 0.09 : lock ? 0.016 : -0.086), -0.155, 0.98)
    let wanted = this.radius + (big ? 2.23 : lock ? 1 : 0)
    if (g.action === 'ult') wanted += 0.68 * sin(body.t * PI)
    this.camDist = snap ? wanted : this.camDist + (wanted - this.camDist) * l
    const desired = at.clone().addScaledVector(forward, -cos(pitch) * this.camDist)
    desired.y += sin(pitch) * this.camDist
    desired.y = Math.max(floor(desired.x, -desired.z) + 0.37, desired.y)
    this.city.cameraLimit(at, desired)
    const camera = this.cam,
      k = this.fx.shake ? this.fx.kick : 0,
      now = g.time
    camera.position.copy(desired)
    const aim = at.clone()
    if (big) aim.addScaledVector(forward, Math.min(2, d * 0.28))
    if (g.pendingTravel) {
      const aimD = body.pos.clone().add(new V(-1.04, 1.65, -2.21))
      const eye = aimD.clone().addScaledVector(forward, -6.2).addScaledVector(right, 2.28)
      eye.y += 1.57
      aim.lerp(aimD, 0.88)
      camera.position.lerp(eye, 0.94)
      this.city.cameraLimit(aim, camera.position)
    }
    if (big && lock) {
      const pivot = body.pos.clone().lerp(lock.pos, 0.34)
      pivot.y = 1.7 + body.air * 0.28 + clamp((d - 3.4) * 0.06) * 0.35 - 0.185 * this.bossCrouch
      const spin = clamp(1.12 - (d - 3.1) * 0.047, 0.45, 1.18) + this.orbit + 0.21 * this.bossCrouch
      const flurry = g.action === 'ult' ? 1.55 * sin(body.t * PI) : 0
      const range = (4.84 + d * 0.44 + flurry) * clamp(this.radius / 5.1, 0.79, 1.55)
      const elev = clamp(this.pitch - 0.045 + flurry * 0.065, 0.068, 0.71)
      const newEye = pivot.clone().addScaledVector(fwd(g.camYaw + spin), -range * cos(elev))
      newEye.y += sin(elev) * range
      camera.position.copy(newEye)
      aim.copy(pivot)
      this.city.cameraLimit(aim, camera.position)
    }
    aim.y += 0.11
    camera.lookAt(aim)
    if (k > 0.005) {
      // 施力方向投影到屏幕的左右轴，横切、直刺和被击退有不同的回弹方向。
      const side = this.fx.direction.dot(new V(1, 0, 0).applyQuaternion(camera.quaternion))
      const thrust = this.fx.direction.dot(new V(0, 0, 1).applyQuaternion(camera.quaternion))
      camera.rotateZ(k * (0.007 * sin(now * 97) - side * 0.015))
      camera.rotateX(k * (0.008 * sin(now * 142) + 0.006))
      camera.rotateY(k * (0.006 * cos(now * 132) - side * 0.009))
      camera.translateX(-side * 0.043 * k)
      camera.translateZ((-0.113 + 0.061 * thrust) * k)
    }
    const f = 55 + (this.fx.shake ? this.fx.zoom * 4.5 - this.fx.power * 1.95 : 0)
    if (Math.abs(f - camera.fov) > 0.001) {
      camera.fov = f
      camera.updateProjectionMatrix()
    }
    camera.updateMatrixWorld()
  }
  draw(g: Journey, dt: number, alpha = 1) {
    const fresh = g !== this.lastG,
      jump = fresh || Math.abs(this.lastD - g.d) > 18
    if (fresh) {
      this.armedUntil = 0
      this.seenBreak = 0
      this.moment.stop()
    }
    if (this.moment.active && g.boss) {
      this.moment.draw(g, this.mainBoss, dt)
      return
    }
    if (fresh) {
      this.fx.reset()
      this.echoT = this.orbit = 0
      this.pitch = 0.24
      this.modelClock = 0
      this.lastG = g
    }
    this.lastD = g.d
    if (fresh) (this.city as any).clearImpacts?.()
    const clip = g.scene
    const body = this.between.player(g, jump ? 1 : alpha)
    this.city.update(
      dt,
      g.time,
      body.pos,
      g.restored || (clip?.id === 'home' && clip.age > 2.65),
      this.gl.shadowMap.enabled && this.film.use,
      clip?.id === 'water'
    )
    const framing = clip ? direct(g, this.cam) : null
    if (!clip) this.camera(g, dt, jump || g.time - g.sceneFinished < 0.045, body)
    this.props(g, dt, this.cam.position)
    for (const [e, m] of this.skins) {
      if (!g.enemies.includes(e)) {
        this.skins.delete(e)
        this.pools[e.kind].push(m)
        m.root.visible = m.shadow.visible = false
      }
    }
    const running = g.freeze <= 0
    if (running) this.modelClock += dt
    for (const e of g.enemies) {
      if (!this.skins.has(e)) {
        const m = this.pools[e.kind].pop()
        if (!m) throw Error('模型数量超出同场上限 ' + e.kind)
        this.skins.set(e, m)
      }
      const m = this.skins.get(e)!
      if (clip && !e.alive) {
        m.root.visible = m.shadow.visible = false
        continue
      }
      m.root.visible = m.shadow.visible = true
      const pose = this.between.opponent(e)
      m.root.position.copy(pose.pos)
      m.root.position.y += pose.height
      m.root.rotation.set(e.state === 'hit' ? 0.18 * sin(pose.timed * PI) : 0, pose.yaw, 0, 'YXZ')
      const death = e.die > 0 ? clamp(1 - e.die * 1.35) : 1
      m.root.scale.setScalar(Math.max(0.0001, death))
      m.shadow.position.copy(pose.pos)
      m.shadow.position.y += 0.046
      m.shadow.scale.setScalar(e.radius * 5.6 * death)
      m.update(pose, this.modelClock, running ? dt : 0)
    }
    const staged = clip ? actorPose(g) : null
    const a = this.hero,
      h = staged?.action || (g.pendingTravel ? 'push' : g.action)
    a.root.visible = this.shadow.visible = staged?.visible ?? true
    a.root.position.copy(staged?.pos || body.pos)
    a.root.position.y += body.air
    a.root.rotation.y = staged?.yaw ?? body.yaw
    const direction = (
      h === 'dodge' ? g.dodgeDir.clone() : g.focus ? g.pos.clone().sub(g.lastPos).normalize() : fwd(g.yaw)
    ).applyAxisAngle(new V(0, 1, 0), -g.yaw)
    // 主动出招或遇敌立刻拔剑。短时间内反复出招不收剑，避免来回切换。
    if (
      g.fighting ||
      (!g.standing && !['interact', 'dodge', 'heal', 'air', 'dead', 'hit'].includes(g.action)) ||
      clip?.id === 'mount'
    )
      this.armedUntil = g.time + 2.44
    const sheathed =
      g.s >= 7 || (clip?.id === 'release' && clip.age > 0.94) || (g.time >= this.armedUntil && !g.fighting)
    if (!fresh && !clip && sheathed !== this.bladeIn) g.sound(sheathed ? 'stowBlade' : 'releaseBlade')
    this.bladeIn = sheathed
    // 注视点与招式判定独立。选中腕甲时沿用当前手腕的位置，不修改敌人的世界坐标。
    const aim = !clip && g.fighting ? g.target : undefined
    let lookAt: V | undefined
    if (aim) {
      if (aim.kind === 'boss' && g.arm && !aim.broken && aim.phase !== 2) lookAt = g.wrist(aim, g.arm)
      else {
        lookAt = aim.pos.clone()
        lookAt.y +=
          aim.height +
          {
            boss: 3.22,
            lion: 0.94,
            kite: 1.72,
            lantern: 1.21,
            shade: 1.61,
            smith: 2.14,
            post: 1.31,
          }[aim.kind]
      }
    }
    const params = {
      lookAt,
      turnAhead: clip ? 0 : body.turnAhead,
      terrain: footing(a.root.position.x, -a.root.position.z, a.root.rotation.y),
      sheathed,
      snapSheath: fresh,
      calm: !g.fighting && !clip,
      time: this.modelClock,
      dt: running ? dt : 0,
      speed: g.pendingTravel ? g.cartSpeed : body.speed,
      action: h,
      t: staged?.age ?? body.t,
      moveX: direction.x,
      moveZ: direction.z,
      air: body.air,
      power: g.power,
      bell: !!g.f.bell,
      tassel: !!g.f.shade,
    }
    a.update(params)
    this.soles(a.feet, a.root.visible)
    this.shadow.position.copy(staged?.pos || body.pos)
    this.shadow.position.y += 0.038
    this.shadow.scale.set(2.4, 1.82, 1)
    this.echoT -= dt
    const crossing = !clip && h === 'ult' && g.t < 0.72 && this.fx.rich && this.echoStrength > 0
    const showEcho = crossing || (!clip && h !== 'ult' && this.echoT > 0 && this.echoStrength > 0)
    this.echo.root.visible = showEcho
    const phase = crossing ? (g.t < 0.32 ? 1 : 2) : 0
    if (phase !== this.echoPhase) this.fx.afterimage.pts.length = 0
    this.echoPhase = phase
    if (crossing) {
      // 两道剑影分两拍从两侧掠过。复用同一个实体，挥剑拖尾由该实体的剑尖重新采样。
      const left = phase === 1,
        t = clamp(left ? g.t / 0.32 : (g.t - 0.32) / 0.4),
        s = left ? 1 : -1
      const c = this.crossing,
        forward = fwd(c.yaw),
        right = fwd(c.yaw - PI / 2)
      this.echo.root.position
        .copy(c.pos)
        .addScaledVector(forward, Math.max(0.3, c.length * (0.14 + t * 0.79)))
        .addScaledVector(right, s * (1.89 - t * 3.07))
      this.echo.root.position.y += 0.16 + 0.21 * sin(t * PI)
      this.echo.root.rotation.y = c.yaw + s * 0.67
      this.echoMat.opacity = 0.248 * this.echoStrength * sin(t * PI)
      this.echoMat.emissiveIntensity = 1.03
      this.echo.update({
        ...params,
        sheathed: false,
        snapSheath: true,
        action: left ? 'light1' : 'light2',
        speed: 0,
        t,
      })
    } else if (showEcho) {
      this.echo.root.rotation.y = g.counter ? face(this.echo.root.position, g.counter.pos) : g.yaw
      this.echoMat.opacity = 0.255 * this.echoStrength * clamp(this.echoT * 5)
      this.echoMat.emissiveIntensity = 0.97
      this.echo.update({
        ...params,
        sheathed: false,
        snapSheath: true,
        action: h === 'counter' ? h : 'dodge',
        speed: 0,
        t: h === 'counter' ? g.t : 0.23,
      })
    }
    const trail = showEcho && (crossing || h === 'counter')
    this.fx.afterimage.draw(
      trail ? this.echo.base.getWorldPosition(new V()) : undefined,
      trail ? this.echo.tip.getWorldPosition(new V()) : undefined,
      dt,
      true,
      0x8fefdf
    )
    this.fx.update(g, dt, this.cam, a.base.getWorldPosition(new V()), a.tip.getWorldPosition(new V()), !!clip)
    this.rim.position.copy(g.pos).addScaledVector(fwd(g.camYaw + 0.42), 6)
    this.rim.position.y += 2.7
    this.rim.target.position.copy(g.pos)
    this.rim.intensity = g.boss ? 1.48 : 0.66
    if (this.quality === 'low') this.gl.render(this.scene, this.cam)
    else
      this.film.render(
        this.scene,
        this.cam,
        framing?.focus ?? (g.boss ? this.cam.position.distanceTo(g.boss.pos) + 3 : this.camDist + 10),
        framing?.blur ?? (g.boss ? 2.6 : 1.3),
        this.fx.flare ? this.fx.power : 0,
        false,
        g.boss ? 1 : 0
      )
  }
}
