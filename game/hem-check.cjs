// node hem-check.cjs         复测 14 条完整路线。
// node hem-check.cjs --full  另测 10 种过渡，各在 24 个步相触发。
// 只检查同侧靴革、金属与丝绸侧摆、后摆的穿插，不包括其他衣片或战斗动作。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const esbuild = require('esbuild')

function loadGame() {
  // 与 test.cjs 一致，使用工程依赖读取实际 GLB、控制器和骨架，产物只写临时目录。
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yunque-hem-'))
  const outfile = path.join(dir, 'hem.cjs')
  try {
    esbuild.buildSync({
      stdin: {
        resolveDir: __dirname,
        contents: [
          'export { Ray, Vector3, Box3, Matrix4 } from "three"',
          'export { createHero } from "./hero"',
          'export { fresh } from "./core"',
          'export { Journey } from "./journey"',
          'export { Between } from "./between"',
          'export { footing } from "./footing"',
        ].join('\n'),
      },
      platform: 'node',
      bundle: true,
      loader: { '.glb': 'binary' },
      outfile,
      banner: {
        js: [
          'global.self=global',
          'global.createImageBitmap=async()=>({width:1,height:1,close(){}})',
          'global.ProgressEvent=class{constructor(type,init){this.type=type;Object.assign(this,init)}}',
        ].join('\n'),
      },
    })
    return require(outfile)
  } finally {
    if (fs.existsSync(outfile)) fs.unlinkSync(outfile)
    fs.rmdirSync(dir)
  }
}

const args = process.argv.slice(2)
assert(args.length === 0 || (args.length === 1 && args[0] === '--full'), '用法 node hem-check.cjs [--full]')
const { Ray, Vector3, Box3, Matrix4, createHero, fresh, Journey, Between, footing } = loadGame()
const hz = 60
const dt = 1 / hz
const phaseCount = 24
const { sin, cos, PI, round } = Math

// 三元组为帧数、移动档位（停、走、跑）、世界航向角。后三条重放实机键盘时序。
const routes = [
  ['walk', [60, 0, 0], [96, 1, 0], [42, 0, 0]],
  ['run', [60, 0, 0], [96, 2, 0], [42, 0, 0]],
  ['shift', [60, 0, 0], [57, 1, 0], [60, 2, 0], [57, 1, 0], [36, 0, 0]],
  ['turn', [60, 0, 0], [78, 1, 0], [75, 1, 180], [42, 0, 0]],
  ['side', [60, 0, 0], [78, 1, 0], [75, 1, 90], [42, 0, 0]],
  ['turn2', [60, 0, 0], [78, 2, 0], [75, 2, 180], [42, 0, 0]],
  ['side2', [60, 0, 0], [78, 2, 0], [75, 2, 90], [42, 0, 0]],
  ['start', [60, 0, 0], [72, 1, 180], [35, 0, 0]],
  ['launch', [60, 0, 0], [72, 2, 180], [35, 0, 0]],
  ['plant', [60, 0, 0], [55, 2, 0], [8, 0, 0], [76, 1, 180], [42, 0, 0]],
  [
    'keyboard',
    [48, 0, 0],
    [69, 1, 0],
    [82, 2, 0],
    [64, 1, 0],
    [70, 1, 180],
    [74, 2, 180],
    [44, 0, 0],
    [72, 2, 180],
    [65, 2, 0],
    [36, 0, 0],
  ],
  ['diagonal', [30, 0, 0], [68, 2, 0], [36, 2, 135], [32, 0, 0]],
  [
    'compare',
    [18, 0, 0],
    [80, 1, 0],
    [88, 2, 0],
    [78, 2, 180],
    [69, 0, 0],
    [57, 1, 0],
    [59, 2, 0],
    [49, 1, 0],
    [47, 1, 180],
    [31, 0, 0],
  ],
]
// 同一串指令以正弦和余弦构造方向向量。180° 时从另一侧起转。
routes.unshift(['other-side', ...routes.find(([name]) => name === 'keyboard').slice(1)])

function transitions() {
  const result = []
  for (const [name, from, to, turn] of [
    ['up', 1, 2, 0],
    ['down', 2, 1, 0],
    ['coast', 1, 0, 0],
    ['stop', 2, 0, 0],
    ['side', 1, 1, 90],
    ['curve', 2, 2, 90],
    ['reverse', 2, 2, 135],
    ['slant', 1, 1, 135],
    ['turn', 1, 1, 180],
    ['dash', 2, 2, 180],
  ]) {
    const stride = from === 1 ? 1.097 : 1.693
    for (let i = 0; i < phaseCount; i++) {
      const frames = round(hz * (0.81 + i / (phaseCount * stride)))
      result.push([name + '@' + i, [39, 0, 0], [frames, from, 0], [36, to, (i % 2 ? -1 : 1) * turn]])
    }
  }
  return result
}

// 任一顶点对目标骨骼的权重超过 10% 就保留整张三角面，避免漏掉衣片边缘。
// 骨骼、材质或索引变化必须明确报错，不能让空集通过。
function surface(mesh, pattern) {
  const { index, attributes } = mesh.geometry
  const { skinIndex, skinWeight } = attributes
  const bones = mesh.skeleton.bones.map((b) => pattern.test(b.name))
  const label = mesh.material.name + ' ' + pattern
  assert(index && skinIndex && skinWeight, '缺少蒙皮索引 ' + label)
  const accepted = new Set()
  for (let i = 0; i < skinIndex.count; i++) {
    for (let j = 0; j < skinIndex.itemSize; j++) {
      if (bones[skinIndex.getComponent(i, j)] && skinWeight.getComponent(i, j) > 0.1) accepted.add(i)
    }
  }
  const points = new Map()
  const point = (i) => {
    if (!points.has(i)) points.set(i, new Vector3())
    return points.get(i)
  }
  const faces = []
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i),
      b = index.getX(i + 1),
      c = index.getX(i + 2)
    if (!accepted.has(a) && !accepted.has(b) && !accepted.has(c)) continue
    faces.push({ id: i / 3, a: point(a), b: point(b), c: point(c), box: new Box3() })
  }
  assert(faces.length > 0, '未找到待测三角面 ' + label)
  const box = new Box3()
  const toRoot = new Matrix4()
  return (inverseRoot) => {
    // 先蒙皮再转入同一角色坐标系，兼容各网格不共用局部变换的模型。
    toRoot.multiplyMatrices(inverseRoot, mesh.matrixWorld)
    box.makeEmpty()
    for (const [i, p] of points) {
      mesh.getVertexPosition(i, p).applyMatrix4(toRoot)
      box.expandByPoint(p)
    }
    assert(Number.isFinite(box.min.lengthSq() + box.max.lengthSq()), '蒙皮坐标异常 ' + label)
    for (const f of faces) f.box.makeEmpty().expandByPoint(f.a).expandByPoint(f.b).expandByPoint(f.c)
    return { material: mesh.material.name, box, faces }
  }
}

const ray = new Ray()
const hit = new Vector3()
const epsilon = 1e-6

// 射线与面命中还须落在有限边内部。只测真实穿越，不计共面重叠或端点相触。
function crosses(a, b, face) {
  ray.origin.copy(a)
  ray.direction.subVectors(b, a)
  const length = ray.direction.length()
  if (length < epsilon) return false
  ray.direction.divideScalar(length)
  if (!ray.intersectTriangle(face.a, face.b, face.c, false, hit)) return false
  const dist = hit.distanceTo(a)
  return dist > epsilon && dist < length - epsilon
}

function cuts(a, b) {
  return crosses(a.a, a.b, b) || crosses(a.b, a.c, b) || crosses(a.c, a.a, b)
}

function overlap(silk, boot) {
  // 两级包围盒只剔除不可能相交的面，最终判定检查两个方向的三角形边。
  if (!silk.box.intersectsBox(boot.box)) return
  const near = boot.faces.filter((g) => g.box.intersectsBox(silk.box))
  for (const f of silk.faces) {
    if (!f.box.intersectsBox(boot.box)) continue
    for (const g of near) {
      if (!f.box.intersectsBox(g.box)) continue
      if (cuts(f, g) || cuts(g, f)) {
        const xyz = hit.toArray().map((x) => round(1000 * x))
        return 'Silk #' + f.id + ' × ' + boot.material + ' #' + g.id + '，局部坐标 mm ' + xyz.join(',')
      }
    }
  }
}

function inspect(root) {
  const inverse = new Matrix4()
  const meshes = new Map()
  root.traverse((obj) => {
    if (!obj.isSkinnedMesh) return
    const name = obj.material.name
    if (!['Silk', 'Hide', 'Bronze'].includes(name)) return
    assert(!meshes.has(name), '同一材质含多个网格，请更新筛选逻辑 ' + name)
    meshes.set(name, obj)
  })
  assert.equal(meshes.size, 3, '需要 Silk、Hide 和 Bronze 三个蒙皮网格')
  const sides = ['R', 'L'].map((side) => {
    const panel = surface(meshes.get('Silk'), new RegExp('^(Back)?(Skirt|Hem)' + side + '$'))
    const lower = new RegExp('^(Foot|Calf)' + side + '$')
    const boots = ['Hide', 'Bronze'].map((name) => surface(meshes.get(name), lower))
    return () => {
      const silk = panel(inverse)
      for (const boot of boots) {
        const detail = overlap(silk, boot(inverse))
        if (detail) return side + ' ' + detail
      }
    }
  })
  return () => {
    inverse.copy(root.matrixWorld).invert()
    return sides.map((sample) => sample()).filter(Boolean)
  }
}

async function check(paths, changes) {
  const hero = await createHero()
  const sample = inspect(hero.root)
  let count = 0,
    total = 0
  for (const [name, ...steps] of paths) {
    const g = new Journey(fresh(), () => {})
    const between = new Between()
    let frame = 0,
      bad = 0
    for (const [index, [length, speed, angle]] of steps.entries()) {
      const yaw = (angle * PI) / 180
      for (let i = 0; i < length; i++, frame++) {
        g.haste = speed === 2
        g.move.set(0, 0, 0)
        if (name === 'keyboard' || name === 'diagonal' || name === 'compare') {
          // 与 main.ts 的 W、S、A+S 数字按键一致。正后方的 X 严格为零。
          // sin(π) 的浮点误差会令 180° 掉头从另一侧起转，变成不同的路线。
          const x = angle === 135 ? -1 : 0
          const z = !speed ? 0 : angle ? 1 : -1
          g.pushControl = -z
          g.move.set(x, 0, z).normalize()
        } else if (speed) g.move.set(-sin(yaw), 0, -cos(yaw))
        between.capture(g)
        g.tick(dt)
        const body = between.player(g, 0)
        hero.root.position.copy(body.pos)
        hero.root.rotation.y = body.yaw
        hero.update({
          time: (frame + 1) * dt,
          dt,
          t: body.t,
          action: g.action,
          speed: body.speed,
          calm: true,
          sheathed: true,
          snapSheath: frame === 0,
          moveZ: -1,
          turnAhead: body.turnAhead,
          terrain: footing(body.pos.x, -body.pos.z, body.yaw),
        })
        // 过渡测试保留完整入步过程，只统计切换后 0.6 秒，和 motion-weight.ts 对齐。
        if (changes && index < 2) continue
        count++
        const issues = sample()
        if (!issues.length) continue
        if (bad === 0) console.error(name, '帧号', frame, '阶段帧', i, issues.join(' / '))
        bad++
      }
    }
    total += bad
    if (!changes || bad > 0) console.log(name, '穿插帧', bad)
  }
  console.log(paths.length, '条路线，每侧', count, '帧，至少一侧相交', total, '帧')
  assert.equal(count, changes ? 10 * phaseCount * 36 : 4251, '检查帧数异常')
  return total
}

async function main() {
  let failed = await check(routes, false)
  if (args.includes('--full')) failed += await check(transitions(), true)
  assert.equal(failed, 0, '靴子穿过衣摆')
  console.log('PASS hem-check')
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
