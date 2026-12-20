import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { fitSole, steepness, supportDrop, type Ground, type LegPose } from './footing'
import { footwork } from './footwork'
import { HeadMotion } from './head-motion'
import { finishCornea, finishLashes } from './cornea'
import { skinFinish } from './complexion'
import { Gaze } from './gaze'
import { hairMaterial, strandField, softHairHighlights, strayHair } from './hair'
import { Gait } from './gait'
import { Brake } from './brake'
import { Contact } from './contact'
import { Pivot } from './pivot'
import data from './hero.glb'
import { modelData } from './resources'
import {
  v,
  q,
  qr,
  direction,
  key,
  moves,
  pose,
  ready,
  bladeRoot,
  bladeEnd,
  guideGrip,
  thrustPhase,
  pushHandle,
  type Key,
} from './poses'

// 角色的地面位移、转向、跳跃高度由战斗层控制。这里的坐标均相对于足底。
export interface HeroState {
  time: number
  dt: number
  speed: number
  action: string
  t: number
  moveX?: number
  moveZ?: number
  air?: number
  power?: number
  calm?: boolean
  bell?: boolean
  tassel?: boolean
  sheathed?: boolean
  snapSheath?: boolean
  terrain?: Ground
  turnAhead?: number
  lookAt?: T.Vector3
  // 观物阁侧看时人物不移动，脚底锚点在滚动台面的坐标系中计算。
  trackPosition?: T.Vector3
}
const { sin, cos, PI, max, min } = Math
const rad = PI / 180,
  TAU = PI * 2
const clamp = (v: number) => min(1, max(0, v))
const smooth = (v: number) => {
  v = clamp(v)
  return v * v * (3 - 2 * v)
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const down = v(0, -1, 0)

let template: Promise<T.Group> | undefined

// 经线固定在绑定姿态中。压花、锤纹和丝绸分别从高度场构造切线法线，随骨骼一同变形。
type Surface = 'Silk' | 'Bronze' | 'Hide'
type Finish = Record<'color' | 'normal', T.DataTexture>
const finishes = new Map<Surface, Finish>()
function patina(kind: Surface): Finish {
  const cache = finishes.get(kind)
  if (cache) return cache
  const copper = kind === 'Bronze',
    leather = kind === 'Hide'
  const n = leather ? 256 : 512,
    pixels = new Uint8Array(n * n * 4),
    normals = new Uint8Array(n * n * 4)
  let seed = leather ? 569 : copper ? 610 : 549
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const height = new Float32Array(n * n),
    grit = new Float32Array(n * n)
  for (let d = 8; d <= n; d *= 2) {
    const amp = (8 / d) ** 0.47
    const values = Float32Array.from({ length: d * d }, () => rand() - 0.5)
    for (let j = 0; j < n; j++) {
      const y = (j * d) / n,
        v = Math.floor(y),
        v2 = (v + 1) % d,
        ty = smooth(y - v)
      for (let i = 0; i < n; i++) {
        const x = (i * d) / n,
          u = Math.floor(x),
          u2 = (u + 1) % d,
          tx = smooth(x - u)
        grit[j * n + i] +=
          amp *
          mix(
            mix(values[v * d + u], values[v * d + u2], tx),
            mix(values[v2 * d + u], values[v2 * d + u2], tx),
            ty
          )
      }
    }
  }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = (TAU * i) / n,
        b = (TAU * j) / n,
        k = j * n + i
      const rough = grit[k],
        speckle = rand() - 0.5
      let tone = 1
      if (copper) {
        const striae = sin(b * 62 + 6 * sin(a + 2 * b) + 0.57 * rough)
        const hammered = smooth((rough - 0.14) * 2.3)
        const scratch = smooth((striae - 0.78) * 5) * smooth((rough + 0.14) * 2.7)
        height[k] = 0.76 * rough + 0.16 * speckle + 0.089 * striae - 0.21 * scratch
        tone = 212 + rough * 36 + 28 * speckle - 44 * hammered + 22 * scratch
      } else if (leather) {
        const creases = 0.5 + 0.5 * sin(18 * a + 6 * cos(b * 4) + 1.11 * sin(13 * b) + 15 * rough)
        const pores = rough + speckle * 0.43
        height[k] = 0.54 * pores + 0.43 * creases
        tone = 210 + 46 * pores + 20 * creases
      } else {
        const warp = b * 112 + 0.21 * sin(5 * a),
          weft = a * 137 + 0.32 * cos(6 * b)
        const thread = cos(warp) * cos(weft) + 0.3 * sin(warp)
        const daisy = cos(3 * a + 1.65 * sin(3 * b)) * cos(3 * b + 1.65 * sin(3 * a))
        const vine = smooth(1 - Math.abs(daisy - 0.17) * 13)
        const wave = sin(11 * a + 3.6 * sin(b * 3) + 2.4 * sin(3 * a + 2 * b))
        const petal = smooth((wave - 0.73) * 5) * smooth((daisy + 0.1) * 2.4)
        const silk = 0.48 * vine + 0.41 * petal + 0.19 * daisy
        height[k] = 0.31 * rough + 0.17 * thread + 0.11 * speckle + 0.57 * silk
        tone = 209 + rough * 17 + 12 * speckle + 8 * thread + 47 * silk
      }
      pixels[4 * k] = pixels[4 * k + 1] = pixels[4 * k + 2] = min(255, max(0, tone))
      pixels[4 * k + 3] = 255
    }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const strength = copper ? 0.81 : leather ? 0.59 : 0.32
      const k = 4 * (j * n + i)
      const dx = (height[j * n + ((i + n - 1) % n)] - height[j * n + ((i + 1) % n)]) * strength
      const dy = (height[((j + n - 1) % n) * n + i] - height[((j + 1) % n) * n + i]) * strength
      const b = 127.5 / Math.sqrt(1 + dx * dx + dy * dy)
      normals[k] = 127.5 + dx * b
      normals[k + 1] = 127.5 + dy * b
      normals[k + 2] = 127.5 + b
      normals[k + 3] = 255
    }
  const texture = (pixels: Uint8Array) => {
    const map = new T.DataTexture(pixels, n, n)
    map.wrapS = map.wrapT = T.RepeatWrapping
    map.generateMipmaps = true
    map.minFilter = T.LinearMipmapLinearFilter
    map.magFilter = T.LinearFilter
    map.anisotropy = 4
    map.needsUpdate = true
    return map
  }
  const finish = { color: texture(pixels), normal: texture(normals) }
  finishes.set(kind, finish)
  return finish
}

function weave(mesh: T.SkinnedMesh<T.BufferGeometry, T.MeshStandardMaterial>, kind: Surface) {
  const g = mesh.geometry,
    p = g.getAttribute('position')
  if (!g.getAttribute('uv')) {
    const uv = new Float32Array(p.count * 2)
    const scale = kind === 'Silk' ? 4.28 : kind === 'Hide' ? 8.91 : 8
    for (let i = 0; i < p.count; i++) {
      uv[2 * i] = (p.getX(i) + 0.82 * p.getZ(i)) * scale
      uv[2 * i + 1] = (p.getY(i) - 0.48 * p.getZ(i)) * scale
    }
    g.setAttribute('uv', new T.BufferAttribute(uv, 2))
  }
  const mat = mesh.material,
    finish = patina(kind)
  mat.map = finish.color
  mat.normalMap = finish.normal
  mat.roughnessMap = finish.color
  mat.color.multiplyScalar(kind === 'Bronze' ? 1.21 : 1.13)
  mat.roughness = kind === 'Bronze' ? 0.48 : kind === 'Hide' ? 0.66 : 0.81
}

function eyelidSpan(g: T.BufferGeometry) {
  // 由闭眼时每条经线的最大位移得到睑板坐标，睫毛在形态混合时仍保持自己的宽度。
  if (!g.getAttribute('lidSpan')) {
    const p = g.getAttribute('position'),
      close = g.morphAttributes.position![1]
    const maxTravel = new Map<number, number>()
    const span = new Float32Array(p.count)
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        dy = Math.abs(close.getY(i) - (g.morphTargetsRelative ? 0 : p.getY(i)))
      maxTravel.set(x, max(maxTravel.get(x) ?? 0, dy))
      span[i] = dy
    }
    for (let i = 0; i < p.count; i++) span[i] /= max(0.00001, maxTravel.get(p.getX(i))!)
    g.setAttribute('lidSpan', new T.BufferAttribute(span, 1))
  }
}

export function loadHero() {
  return (template ??= modelData(data)
    .then((buffer) => new GLTFLoader().parseAsync(buffer, ''))
    .then((g) => g.scene))
}
export async function createHero() {
  const group = clone(await loadHero())
  const root = new T.Group()
  root.name = 'Sword Hero'
  root.add(group)
  const look = new T.Vector2(0, 2.4)
  const closure = { value: 0 }
  const bones: Record<string, T.Bone> = {}
  const layers: Record<string, T.SkinnedMesh<T.BufferGeometry, T.MeshStandardMaterial>> = {}
  group.traverse((obj) => {
    const bone = obj as T.Bone,
      mesh = obj as T.SkinnedMesh<T.BufferGeometry, T.MeshStandardMaterial>
    if (bone.isBone) bones[bone.name] = bone
    if (mesh.isSkinnedMesh) {
      mesh.material =
        mesh.material.name === 'Hair' && mesh.geometry.hasAttribute('uv')
          ? hairMaterial(mesh.material)
          : mesh.material.clone()
      const mat = mesh.material
      layers[mat.name] = mesh
      if (mat.name === 'Hair' || mat.name === 'Fibers') strandField(mesh.geometry)
      if (mat.name === 'Silk' || mat.name === 'Bronze' || mat.name === 'Hide') weave(mesh, mat.name)
      mesh.castShadow =
        mat.name === 'Silk' ||
        mat.name === 'Hair' ||
        mat.name === 'Skin' ||
        mat.name === 'Face' ||
        mat.name === 'Bronze' ||
        mat.name === 'Hide'
      mesh.receiveShadow = false
      mesh.frustumCulled = false
      mesh.boundingSphere = new T.Sphere(v(0, 1, 0), 2.35)
      if (mat.name === 'Steel') mat.emissive.setHex(0x54677e)
      if (mat.name === 'Runes') mat.emissive.setHex(0x1b6462)
      if (mat.name === 'Fibers') {
        mat.map = strayHair()
        mat.side = T.DoubleSide
        mat.alphaTest = 0.002
        mat.roughness = 0.83
        mat.envMapIntensity = 0.34
        mat.transparent = true
        mat.depthWrite = false
        mat.forceSinglePass = true
        softHairHighlights(mat)
      }
      if (mat.name === 'Lid') {
        eyelidSpan(mesh.geometry)
        skinFinish(mat, closure)
      }
      if (mat.name === 'Cornea') finishCornea(mat, look, closure)
      if (mat.name === 'Lash') finishLashes(mat)
      if (mat.name === 'Face') {
        skinFinish(mat)
        if (!mesh.geometry.userData.faceTint) {
          const p = mesh.geometry.getAttribute('position')
          const ambient = mesh.geometry.getAttribute('color')
          const tint = new Float32Array(3 * p.count)
          for (let i = 0; i < p.count; i++) {
            const y = p.getY(i),
              z = p.getZ(i)
            const under =
              smooth((1.534 - y + 0.32 * z) / 0.026) *
              smooth((y - 1.436) / 0.061) *
              smooth((z + 0.077) / 0.038)
            const ear = smooth((y - 1.491) / 0.053) * smooth((z + 0.042) / 0.056)
            const light = 1 - 0.28 * under - 0.17 * ear
            tint[3 * i] = light * (ambient?.getX(i) ?? 1)
            tint[3 * i + 1] = light * (ambient?.getY(i) ?? 1)
            tint[3 * i + 2] = light * (ambient?.getZ(i) ?? 1)
          }
          mesh.geometry.setAttribute('color', new T.BufferAttribute(tint, 3))
          mesh.geometry.userData.faceTint = true
        }
        mat.vertexColors = true
      }
    }
  })
  const base = new T.Object3D(),
    tip = new T.Object3D()
  base.name = 'bladeBase'
  tip.name = 'bladeTip'
  base.position.set(0, 0, -bladeRoot)
  tip.position.set(0, 0, -bladeEnd)
  bones.Jian.add(base, tip)
  // 在人物局部空间计算关节姿态，避免每个关节反复更新整棵场景树。
  const rotations: Record<string, T.Quaternion> = {}
  const positions: Record<string, T.Vector3> = {}
  for (const name in bones) {
    rotations[name] = q()
    positions[name] = v()
  }
  function place(name: string, rot: T.Quaternion, absolute = false) {
    const b = bones[name],
      p = b.parent!.name
    if (absolute) {
      rotations[name].copy(rot)
      b.quaternion.copy(rotations[p]).invert().multiply(rot)
    } else {
      b.quaternion.copy(rot)
      rotations[name].copy(rotations[p]).multiply(rot)
    }
    positions[name].copy(b.position).applyQuaternion(rotations[p]).add(positions[p])
  }
  // 两骨 IK。目标超出范围时保持少量弯曲，避免膝肘翻转。
  function solve(upper: string, lower: string, goal: T.Vector3, pole: T.Vector3, a: number, b: number) {
    const start = positions[upper],
      dir = goal.clone().sub(start)
    const dist = min(a + b - 0.001, max(0.078, dir.length()))
    dir.normalize()
    const proj = (a * a + dist * dist - b * b) / (2 * dist)
    pole.addScaledVector(dir, -pole.dot(dir)).normalize()
    const elbow = pole.multiplyScalar(Math.sqrt(max(0, a * a - proj * proj))).addScaledVector(dir, proj)
    place(upper, q().setFromUnitVectors(down, elbow.clone().normalize()), true)
    const fore = dir.multiplyScalar(dist).sub(elbow).normalize()
    place(lower, q().setFromUnitVectors(down, fore), true)
    return fore
  }
  const headMotion = new HeadMotion()
  const gaze = new Gaze()
  const gait = new Gait(),
    brake = new Brake(),
    contact = new Contact(),
    pivot = new Pivot()
  let last = '',
    elapsed = 0,
    holster = 0
  let pushPhase = 0,
    pushSpeed = 0,
    atRest = 0,
    slopeDrop = 0
  const grips = { R: v(0, 1, 0), L: v(0, 1, 0) }
  const seamX = [bones.SkirtR.position.x, bones.SkirtL.position.x]
  let previous = ready(0),
    start = ready(0)
  function update(s: HeroState) {
    const t = clamp(s.t || 0),
      now = s.time || 0,
      dt = min(0.1, max(0, s.dt || 0))
    const action = s.action || 'idle',
      run = action === 'run' || (action === 'idle' && s.speed > 0.1)
    const pushing = action === 'push'
    // 推车发生在归剑之后。直接切入推车镜头时也要让剑留在鞘里。
    holster = pushing
      ? 1
      : s.snapSheath
        ? Number(!!s.sheathed)
        : clamp(holster + (s.sheathed ? dt / 0.91 : -dt / (action === 'idle' || run ? 0.294 : 0.135)))
    const slow = sin(now * 2.65)
    const ground = run || action === 'idle' || action === 'charge'
    const terrain = s.terrain,
      slope = steepness(terrain)
    const freeStep = !!s.calm && !s.snapSheath && ground && action !== 'charge'
    const lead = ground ? s.turnAhead || 0 : 0
    const origin = s.trackPosition ?? root.position
    pivot.update(origin, root.rotation.y, dt, freeStep, s.speed, gait.phase, lead)
    const steps = gait.steps
    gait.update(
      max(s.speed, pivot.pace),
      s.moveX || 0,
      s.moveZ || 0,
      dt,
      ground,
      slope,
      pivot.active || pivot.turning
    )
    const braking = freeStep && !pivot.active && (brake.active || !pivot.turning)
    brake.update(origin, root.rotation.y, s.speed, dt, braking, pivot.turning)
    contact.update(origin, root.rotation.y, dt, s.speed, freeStep && !brake.planted)
    gait.phase = pivot.handover ?? brake.nextStep ?? gait.phase
    // 探索中急停和旋身会调整着地时机，等两条腿解算完再根据实际鞋底计步。
    if (freeStep) gait.steps = steps
    const phase = gait.phase
    gait.follow(pivot.balance(phase, dt), lead, dt)
    const locomotion = gait.weight * (0.24 + 0.55 * gait.run + 0.21 * gait.fast)
    const swing = sin(TAU * phase),
      breath = slow * 0.004
    pushSpeed = pushing ? mix(pushSpeed, min(max(0, s.speed || 0), 3.6), 1 - Math.exp(-dt * 19)) : 0
    const pushPace = pushSpeed / 3.6
    const weight = smooth(pushSpeed / 0.68)
    const cadence = 0.61 + 1.61 * pushPace
    if (pushing) pushPhase = (pushPhase + dt * cadence * smooth(pushSpeed / 0.26)) % 1
    const pushBeat = TAU * pushPhase
    const r = pushing ? 0.54 * pushPace : action === 'idle' || run ? locomotion : 0
    const isLeap = action === 'air' || (s.air || 0) > 0.08
    const dash = action === 'dodge',
      stun = action === 'dead',
      big = action === 'ult'
    const thrust = thrustPhase(action, t)
    const gust = action === 'shatter' ? smooth((t - 0.21) / 0.21) * (1 - smooth((t - 0.65) / 0.35)) : 0
    const wave = sin(PI * t)
    let target = pose(moves[action] || [ready(0), ready(1)], t)
    if (pushing) {
      target[6] = 2.4 * sin(pushBeat + 0.4) * weight
      target[7] += 6.4 * pushPace + 1.4 * weight * cos(2 * pushBeat) + 1.5 * slow
      target[8] = 2 * weight * sin(pushBeat)
      target[9] += 0.013 * pushPace + (0.017 + 0.021 * pushPace) * weight * cos(2 * pushBeat - 0.15)
      target[13] *= 1 - weight
    }
    if (action === 'idle' || run) target = gait.body(t, breath, holster > 0.74)
    // 非战斗时放下肩肘，将重心交给左腿。进入警戒和起步时收回站姿。
    atRest = mix(atRest, Number(!!s.calm && action === 'idle'), 1 - Math.exp(-dt * (s.calm ? 8 : 16)))
    const relax = ground && action !== 'charge' ? atRest : 0
    if (relax > 0) {
      const ease = sin(now * 0.75)
      const wait = key(
        t,
        0.305 + 0.004 * slow,
        0.797 + breath,
        -0.072 + ease * 0.012,
        62 + ease * 2,
        -39.5 + slow,
        // 持剑静立时右肩微送，颈部向来路回望。归鞘后逐步恢复正向，避免影响摆臂。
        2.2 + ease + 12.1 * (1 - holster),
        0.45 + slow * 0.72,
        -1.9 + ease * 0.44,
        0.019,
        -0.278 - 0.005 * slow,
        0.801 + breath,
        -0.082 - ease * 0.013,
        0.059
      )
      target = target.map((n, i) => mix(n, wait[i], relax)) as Key
    }
    if (action !== last) {
      start = previous
      elapsed = 0
    }
    elapsed += dt
    if (last && elapsed < 0.104) {
      const w = smooth(elapsed / (action === 'parry' ? 0.071 : 0.104))
      target = target.map((x, i) => mix(start[i], x, w)) as Key
    }
    previous = target
    last = action
    // 收鞘先侧身把剑尖送到鞘口，再沿原轴归位。剑入鞘后双手可以自由摆臂。
    if (holster > 0) {
      const frame = pose(
        [
          ready(0),
          key(0.29, 0.05, 1.456, -0.86, -176, -31, 50, 19, 0, 0.08, -0.222, 1.01, -0.076, 0.18),
          key(0.74, -0.147, 1.073, -0.17, -171, -34, 31, 11, 0, 0.051, -0.213, 0.996, -0.076, 0.157),
          key(1, 0.334, 0.837, -0.167, 67, -27, 7, 2, -1, 0.029, -0.291, 0.86, -0.169, 0.085),
        ],
        holster
      )
      const amount = smooth(holster / 0.22) * (1 - smooth((holster - 0.79) / 0.21))
      // 跑动中拔剑只转肩与胸，保留髋部高度和支撑脚的时间曲线。
      target = target.map((x, i) =>
        mix(x, frame[i], amount * (ground && (i === 9 || i === 13) ? 1 - gait.weight : 1))
      ) as Key
    }
    const [, x, y, z, az, el, rotation, bendBody, weightShift, sink, lx, ly, lz, stride, paired] = target
    // 归鞘后两手都要离柄。切换预览姿势时，前一招残留的双手权重不能让左腕继续追着剑柄旋转。
    const mainGrip = 1 - smooth((holster - 0.74) / 0.18)
    const two = paired * mainGrip
    const dashSide = dash ? (s.moveX || 0) * wave : 0
    const posture = gait.arms.posture(
      rotation,
      bendBody,
      weightShift,
      dt,
      ground && !!s.calm && holster > 0.97
    )
    const scan = gaze.follow(now, s.lookAt ? 0 : relax * (1 - gait.weight))
    const turn = posture.turn + pivot.chest * 15 - 14 * dashSide + scan.x * 0.16
    const lean =
      posture.lean * (1 - 0.67 * Math.abs(dashSide)) + pivot.chest * (4.6 + 6.3 * r) - 17 * dashSide
    // 急转先压低身体，把重心搬向支撑脚。刹停的后仰不能盖过这一动作。
    const brakingLean =
      gait.arms.press * (gait.arms.press < 0 ? 3.2 : 5.6) * (1 - 0.9 * Math.abs(pivot.chest))
    const bow =
      posture.bow +
      (freeStep ? brakingLean + 4.4 * Math.abs(pivot.chest) + 102 * pivot.sink + 3.6 * brake.brace : 0) +
      (ground && terrain ? clamp(terrain(0, -0.54) - terrain(0, 0.54)) * 17 * gait.weight : 0)
    const baseY = pivot.body(brake.body(0.94 + breath * (1 - thrust) - sink), dt)
    const hipYaw = ground
      ? turn * 0.33 * (1 - gait.weight) + gait.hipYaw - lead * 5
      : turn * 0.33 - (pushing ? weight * 5 * cos(pushBeat) : 0)
    bones.Pelvis.position.set(
      (pushing ? 0.031 * weight * sin(pushBeat) : ground ? gait.hipX : 0) -
        0.00072 * lean -
        0.023 * relax +
        brake.offset +
        pivot.shift,
      baseY,
      stun ? 0.16 * t : pushing ? 0.027 - 0.018 * pushPace : -0.181 * thrust + 0.023 * brake.brace
    )
    place('Pelvis', qr(bow * 0.15, hipYaw, lean * 0.18 + (ground ? gait.hipRoll : 0)))
    const legs: LegPose[] = []
    let needed = 0
    const recovery = Math.exp(-dt * 11)
    for (const side of ['R', 'L']) {
      const j = side === 'R' ? 1 : -1
      const f = ((pushing ? pushPhase : phase) + (j === 1 ? 0 : 0.5)) % 1
      // 负重迈步要留出双脚同时着地的短暂时段。支撑期脚掌向后移动的速度跟随车速。
      const sideOffset = pushing ? 0.145 - 0.04 * weight : 0.129 + max(0, sink - 0.02) * 0.67
      const goal = v(j * sideOffset, 0.105, -stride * j)
      let pitch = 0,
        footYaw = 0,
        pole = v(j * 0.25, 0, -1)
      if (pushing) {
        const step = 0.624 - 0.118 * pushPace
        const contact = f < step
        const k = contact ? f / step : (f - step) / (1 - step)
        const travel = contact ? 1 - 2 * k : -cos(PI * k)
        goal.z -= (travel * 0.5 * pushSpeed * step) / cadence
        goal.y = 0.105 + (contact ? 0 : sin(PI * k) ** 1.31 * (0.07 + 0.047 * pushPace)) * weight
        pitch =
          weight *
          (contact
            ? 11 * (1 - smooth(k / 0.28)) - 27 * smooth((k - 0.57) / 0.43)
            : mix(-27, 11, k) - 16 * sinp1(k))
        goal.y += 0.105 * (cos(pitch * rad) - 1) + max(-0.187 * sin(pitch * rad), 0.062 * sin(pitch * rad))
      } else if (ground) {
        const foot = gait.foot(j, goal.x, goal.z)
        goal.copy(foot.goal)
        pitch = foot.pitch
        footYaw = foot.yaw
        pole = foot.knee
      }
      if (!ground && !pushing && !isLeap) {
        const shift = footwork(action, t, j, goal, pole, s.moveX, s.moveZ)
        if (shift) {
          pitch = shift.pitch
          footYaw = shift.yaw
        }
      }
      goal.x -= j * 0.116 * thrust
      goal.z += (j > 0 ? -0.17 : -0.102) * thrust
      if (isLeap) {
        goal.y += j > 0 ? 0.31 : 0.16
        goal.z += j > 0 ? -0.15 : 0.27
        pitch = -36
      }
      if (stun && j < 0) {
        goal.z = 0.5 * smooth(t / 0.47)
        pitch = -73 * t
        goal.y = 0.105 * cos(pitch * rad) - 0.19 * sin(pitch * rad)
      }
      let yaw = footYaw - j * 8 + turn * 0.16 + (j > 0 ? -4 : 45) * thrust
      if (ground) {
        const swivel = pivot.place(j, goal, pitch, yaw)
        pitch = swivel.pitch
        yaw = swivel.yaw
        if (!brake.active) contact.place(j, goal, pitch, yaw, pivot.opening(j), pivot.active)
        if (freeStep && !brake.active && !terrain) {
          place('Thigh' + side, q())
          const hip = positions['Thigh' + side]
          pitch = contact.roll(hip, goal, pitch, yaw)
          const rise =
            goal.y - 0.105 * cos(pitch * rad) - max(-0.193 * sin(pitch * rad), 0.063 * sin(pitch * rad))
          const support = 1 - smooth((rise - 0.002) / 0.026)
          needed = max(needed, min(0.027, supportDrop(hip, goal, support)))
        }
        const step = brake.place(j, goal, pitch, yaw)
        pitch = step.pitch
        yaw = step.yaw
        if (brake.active) contact.place(j, goal, pitch, yaw)
        if (freeStep && !terrain) {
          if (brake.active) place('Thigh' + side, q())
          // 先扣除收步时骨盆尚未恢复的高度，避免同一帧同时屈膝和下压髋部两次。
          contact.soften(positions['Thigh' + side], goal, pitch, brake.active ? slopeDrop * recovery : 0)
        }
        if (pivot.remember(j, goal, pitch, yaw)) gait.steps++
      }
      const slopePose = terrain && !stun && !isLeap ? fitSole(terrain, goal, pitch, yaw) : undefined
      const bearing = brake.bearing(j)
      if (slopePose || bearing) {
        place('Thigh' + side, q())
        // 急停承重时保留约 16° 屈膝，不让支撑腿在换脚前完全伸直。
        const reach = bearing ? 0.808 : 0.815
        needed = max(needed, supportDrop(positions['Thigh' + side], goal, slopePose?.contact ?? 1, reach))
      }
      legs.push({ side, goal, pole, rot: slopePose?.rot || qr(-pitch, yaw, 0), phase: f })
    }
    // 下坡一侧先让髋，换脚时平滑升回。双腿取同一骨盆，避免拉长小腿。
    const hill = slope * (ground ? gait.weight : pushing ? weight : 0)
    const downGrade = terrain ? clamp((terrain(0, 0.5) - terrain(0, -0.5)) * 2.67) : 0
    const settle = hill * (0.057 + 0.017 * downGrade + 0.011 * gait.run)
    slopeDrop = max(needed, mix(slopeDrop, settle, 1 - (settle > slopeDrop ? Math.exp(-dt * 18) : recovery)))
    if (slopeDrop > 0.00001) {
      bones.Pelvis.position.y -= slopeDrop
      positions.Pelvis.y -= slopeDrop
    }
    place('Spine', qr(bow * 0.39, turn * 0.29, lean * 0.37))
    place('Chest', qr(bow, turn, lean), true)
    place('Neck', qr(-bow * 0.34 - scan.y * 0.39, -turn * 0.41 + lead * 13.5 + 0.43 * scan.x, -lean * 0.33))
    place(
      'Head',
      qr(
        stun
          ? bow * 1.21
          : 3 +
              0.12 * bow +
              (action === 'win' ? 12 * t : 0) +
              0.55 * slow -
              2 * thrust -
              1.55 * relax +
              (s.calm ? 3.36 + 0.38 * sin(1.1 * now) - scan.y : 0),
        turn * 0.18 + lead * 29 + sin(now * 1.7) * 1.4 - 5 * thrust - 3.1 * relax + scan.x,
        lean * 0.24 - 0.158 * scan.x
      ),
      true
    )
    // 散步时衣裾自然下垂，疾跑时抬腿和风压才把衣片向外带起。
    const freeHand = ground ? smooth((holster - 0.76) / 0.22) : 0
    const stroll = freeHand * clamp(gait.arms.stride - gait.arms.pace)
    const stand = freeHand * (1 - gait.arms.stride)
    const rush = freeHand * gait.arms.pace
    for (const { side, goal, pole, rot, phase: f } of legs) {
      const j = side === 'R' ? 1 : -1
      place('Thigh' + side, q())
      solve('Thigh' + side, 'Calf' + side, goal, pole, 0.416, 0.4)
      place('Foot' + side, rot, true)
      const skirtSwing = sin(TAU * f + 0.13)
      const lift =
        4 + 12 * r + 7 * skirtSwing * r + 19 * wave * Number(dash) + (34 + 7 * sin(now * 4 + j)) * gust
      const drag = 3 + 14 * r + sin(TAU * f - 1) * 9 * r + (42 + 13 * sin(now * 5 + j)) * gust
      // 行走中把侧褶向外挪过大腿，同时收窄腰褶，为手掌保留空间。
      const air = mix(r, gait.arms.pace + 0.24 * stroll, freeHand)
      const knee = positions['Calf' + side]
      const reach = j * (mix(knee.x, goal.x, 0.35) - positions['Thigh' + side].x)
      const outside = smooth((reach - 0.008) / 0.102) * freeHand
      const flare = 4 + 10 * air + sink * 41 - 9.8 * stroll - 11 * stand - 10 * rush + 2.1 * outside
      const skirt = bones['Skirt' + side]
      skirt.position.x = seamX[+(j < 0)] + j * 0.041 * stroll
      skirt.scale.x = 1 - 0.315 * stroll
      place('Skirt' + side, qr(lift, -turn * 0.26, j * flare))
      // 屈膝转身时，前伸的膝盖只撑开本侧下摆。起跑时让风压重新接管。
      const flex = smooth((-knee.z - 0.125) / 0.153)
      const spread = (3.1 + 7.4 * flex) * max(smooth(stroll), pivot.sink * 11 * freeHand) + 21 * outside
      place(
        'Hem' + side,
        qr(
          drag,
          -turn * 0.14,
          j * (3 + 3 * slow + (1 + 4 * skirtSwing) * stroll + 8.5 * stand + 13 * rush + spread)
        )
      )
      // 后摆有单独的开衩。收步时后脚还在空中，让靴跟把同侧后摆带起，再随落脚收回。
      const high = smooth((goal.y - 0.444) / 0.108)
      // 脚跟还在身后时，急停会先撤掉抬摆风压。随跑速减小提前让出靴筒空间。
      const clearance = 0.441 + 0.043 * rush
      const heel = smooth((goal.z + 0.77 * goal.y - clearance) / 0.18) * (freeHand - 0.62 * rush * (1 - high))
      place('BackSkirt' + side, qr(lift + 6.7 * heel, -turn * 0.26, j * (1 + 4 * r + 17 * sink)))
      place('BackHem' + side, qr(drag + 13.5 * heel, -turn * 0.14, j * (1.2 + slow + 2.3 * r)))
    }
    place(
      'Sheath',
      qr(-12 * r + 3 * sin(now * 4) * r - 15 * sink + 22 * gust, -10 + 3 * slow - 4 * r - 12 * gust, 0)
    )
    const sheathing = smooth((holster - 0.29) / 0.43),
      sheathed = holster > 0.74
    const blade = direction(az, el)
    const sides = ['R', 'L'] as const
    for (const side of sides) {
      const right = side === 'R',
        j = right ? 1 : -1
      const shrug = gait.arms.shrug(j)
      place(
        'Shoulder' + side,
        qr(0, shrug.yaw * freeHand, Math.max(0, (right ? y : ly) - 1.415) * j * 20 + shrug.rise * freeHand)
      )
      place('Upper' + side, q())
    }
    const sheathDir = v(-0.148, -0.559, 0.82).normalize().applyQuaternion(rotations.Sheath)
    const sheathGrip = positions.Sheath.clone().addScaledVector(sheathDir, -0.13)
    const impact = v(x, y, z).lerp(sheathGrip, sheathing)
    if (holster > 0.23) {
      const toward = positions.Sheath.clone().sub(impact).normalize()
      blade.lerp(toward, smooth((holster - 0.23) / 0.116)).normalize()
    }
    const { wrists, poles } = guideGrip(
      impact,
      blade,
      { R: positions.UpperR, L: positions.UpperL },
      two,
      grips,
      thrust
    )
    const swordRot = q().setFromUnitVectors(v(0, 0, -1), blade)
    swordRot.multiply(q().setFromAxisAngle(v(0, 0, 1), 0.29 + 1.06 * thrust))
    for (const side of sides) {
      const right = side === 'R',
        grab = right ? mainGrip : two
      const shoulder = positions['Upper' + side]
      const free = right ? v(x, y, z) : v(lx, ly, lz)
      if (!pushing) free.y -= slopeDrop
      if (pushing) {
        const j = right ? 1 : -1
        const axis = v(0, 0.136 + 0.077 * pushPace + 0.029 * sin(pushBeat * 2), 1).normalize()
        const handle = v(j * pushHandle.x, pushHandle.y, pushHandle.z)
        const target = free.lerp(handle, smooth(elapsed / 0.104)).addScaledVector(axis, 0.067)
        solve('Upper' + side, 'Fore' + side, target, v(j * 0.76, -1, 0.25), 0.296, 0.261)
        // 两手虎口朝内，杆轴在掌心局部 +Z/-Z 方向。手掌和手腕共用同一旋转。
        const across = v(j, 0, 0)
        const rot = q().setFromRotationMatrix(
          new T.Matrix4().makeBasis(axis.clone().cross(across), axis, across)
        )
        place('Hand' + side, rot, true)
        continue
      }
      const target = free.clone().addScaledVector(shoulder.clone().sub(free).normalize(), 0.067)
      const release = (1 - grab) * freeHand
      target.lerp(impact.clone().add(wrists[side]), grab)
      const toward = shoulder.clone().sub(target).normalize()
      const bend = 1 - smooth(grips[side].dot(toward) / 0.59)
      const pole = poles[side].lerp(grips[side], 0.88 * bend * grab)
      const arm = release > 0 ? gait.arms.target(right ? 1 : -1, shoulder) : undefined
      if (arm) {
        target.lerp(arm.end, release)
        pole.lerp(arm.pole, release)
      }
      const fore = solve('Upper' + side, 'Fore' + side, target, pole, 0.296, 0.261)
      const handRot = q().setFromUnitVectors(down, fore)
      if (arm) handRot.multiply(qr(release * arm.relax, release * arm.pronate, release * arm.roll))
      if (grab > 0) {
        const zAxis = blade.clone().negate()
        const xAxis = grips[side].clone().cross(zAxis).normalize()
        const grip = q().setFromRotationMatrix(new T.Matrix4().makeBasis(xAxis, grips[side], zAxis))
        handRot.slerp(grip, grab)
      }
      place('Hand' + side, handRot, true)
    }
    // 收剑后先放松虎口、再舒展末节。疾跑时维持虚握，推车或拔剑之前重新合拢。
    const fingers = layers.Skin.morphTargetInfluences
    if (fingers) {
      const open = pushing
        ? 0
        : smooth((holster - 0.755) / 0.199) * (1 - 0.019 * gait.arms.stride - 0.355 * gait.arms.pace)
      fingers[0] = 1 - Math.abs(2 * open - 1)
      fingers[1] = max(0, 2 * open - 1)
    }
    const curl = freeHand * (1 - 0.47 * gait.arms.pace)
    place('FingersL', qr(0, 0, pushing ? 22 : 21 * two + 11 * r + 5 * curl))
    place('MidL', qr(0, 0, pushing ? 68 : 63 * two + 12 * r + 9 * curl))
    place('EndsL', qr(0, 0, pushing ? 49 : 47 * two + 5 * r + 6 * curl))
    bones.Jian.position.set(0, -0.067, 0)
    if (sheathed) {
      bones.Jian.position
        .copy(sheathGrip)
        .sub(positions.HandR)
        .applyQuaternion(rotations.HandR.clone().invert())
    }
    place('Jian', swordRot, true)
    layers.Steel.visible = layers.Runes.visible = !sheathed
    const pendant = v(0.09 * sin(now * 4) + turn * 0.005, -1, 0.15 + 0.67 * r).normalize()
    place('Pendent', q().setFromUnitVectors(v(0.012, -0.104, 0.2).normalize(), pendant), true)
    place(
      'Knot',
      qr(12 * r + 6 * swing * r + 4 * slow + 63 * gust, -turn * 0.37, 9 + 6 * sin(now * 3) + 36 * gust)
    )
    const whip = max(r, dash ? wave : 0, big ? wave : 0.0)
    const intent = headMotion.animate(
      {
        time: now,
        dt,
        yaw: root.rotation.y,
        head: rotations.Head,
        elevation: root.position.y + positions.Head.y,
        effort: whip,
        wind: gust,
        lead,
        turned: turn,
        calm: !!s.calm || pushing || stun || action === 'win',
        slump: stun ? bow : 0,
        attack: big || action === 'charge' || action === 'parry' || !!thrust || action === 'shatter',
      },
      look,
      place
    )
    const atRestLid = gaze.update(
      look,
      now,
      dt,
      intent,
      s.speed,
      rotations.Head,
      positions.Head,
      root.rotation.y,
      root.position,
      s.lookAt
    )
    const facial = layers.Face?.morphTargetInfluences
    if (facial) facial[0] = intent
    layers.Bell.visible = !!s.bell
    layers.Tassel.visible = !!s.tassel
    const eyelids = layers.Lid?.morphTargetInfluences
    if (eyelids) {
      // 上睑先快速闭合，再稍慢地睁开。定格使用场景时间，拔剑接触时保持视线清楚。
      const cycle = now % 16.37
      const blink = (at: number) =>
        smooth((cycle - at + 0.082) / 0.082) * (1 - smooth((cycle - at - 0.016) / 0.134))
      const reflex = stun
        ? smooth(t / 0.42)
        : action === 'hit'
          ? smooth(t / 0.12) * (1 - smooth((t - 0.23) / 0.26))
          : action === 'idle' || run || pushing
            ? max(blink(2.73), blink(6.94), blink(7.25), blink(12.43))
            : 0
      const close = mix(atRestLid, 1, reflex)
      eyelids[0] = 1 - Math.abs(2 * close - 1)
      eyelids[1] = max(0, 2 * close - 1)
      const lashes = layers.Lash?.morphTargetInfluences
      if (lashes) {
        lashes[0] = eyelids[0]
        lashes[1] = eyelids[1]
      }
      closure.value = close
    }
    for (let i = 1; i <= 3; i++) {
      const mat = layers['Leaf' + i].material
      // 回锋残影共用透明基础材质，不包含自发光通道。
      if (!mat.emissive) continue
      mat.emissive.setHex(i <= (s.power || 0) ? 0x61f5dc : 0x4e2407)
      mat.emissiveIntensity = 1 + 0.25 * sin(now * 4)
    }
    if (layers.Runes.material.emissive)
      layers.Runes.material.emissiveIntensity =
        action === 'charge' ? 1 + 5 * t : big || action === 'counter' ? 5 : 0.45 + 0.19 * (s.power || 0)
    root.updateMatrixWorld(true)
  }
  update({ action: 'idle', speed: 0, time: 0, t: 0, dt: 0.016 })
  return {
    root,
    update,
    base,
    tip,
    feet: [bones.FootL, bones.FootR],
    get stepCount() {
      return gait.steps + Math.floor(2 * pushPhase)
    },
  }
}
const sinp1 = (t: number) => sin(PI * t)
