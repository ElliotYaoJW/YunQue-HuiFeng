// 本工具只读取公开的 CMU 骨骼动作，提取重新配长与转向后的步态周期。
// node bake-gait.cjs --inspect
const fs = require('node:fs')
const path = require('node:path')
const { BVHLoader } = require('three/addons/loaders/BVHLoader.js')
const { Vector3, Quaternion } = require('three')
const { PI, sin, cos, sqrt, atan2, hypot, min, max } = Math
const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z)
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length
const mid = (a, b) => a.clone().lerp(b, 0.5)
const diff = (a, b) => a.clone().sub(b)
const fd = (n) => Number(n.toFixed(3))
function parse(file) {
  const raw = fs.readFileSync(path.join(__dirname, '../motion/', file + '.bvh'), 'utf8')
  const { skeleton: s, clip: c } = new BVHLoader().parse(raw)
  const map = Object.fromEntries(s.bones.map((b) => [b.name, b]))
  const N = c.tracks[0].times.length
  const take = c.tracks.map((t) => {
    const [name, field] = t.name.split('.')
    return (i) => map[name][field].fromArray(t.values, i * t.getValueSize())
  })
  const legLen = mean(
    ['Right', 'Left'].map((x) => map[x + 'Leg'].position.length() + map[x + 'Foot'].position.length())
  )
  const scale = 0.816 / legLen
  const poses = []
  for (let i = 0; i < N; i++) {
    for (const action of take) action(i)
    s.bones[0].updateMatrixWorld(true)
    const body = {}
    for (const [name, b] of Object.entries(map)) {
      if (name === 'ENDSITE') continue
      body[name] = v().setFromMatrixPosition(b.matrixWorld).multiplyScalar(scale)
    }
    body.p = mid(body.RightUpLeg, body.LeftUpLeg)
    poses.push(body)
  }
  const direction = diff(poses[N - 8].p, poses[9].p)
  const angle = atan2(direction.x, -direction.z)
  const rot = new Quaternion().setFromAxisAngle(v(0, 1, 0), angle)
  for (const b of poses) for (const p of Object.values(b)) p.applyQuaternion(rot)
  if (process.argv.includes('--inspect')) {
    console.log(file, N, scale, 'direction', angle, 'avg', fd(hypot(direction.x, direction.z) / ((N - 17) / 120)))
    console.log('i    | hip xyz     |  right fwd lift toe |left fwd lift toe | R Leg xyz | L hand z')
    for (let i = 2; i < N; i += Math.floor(N / 25)) {
      const b = poses[i],
        r = b.RightFoot,
        l = b.LeftFoot
      console.log(
        [
          i,
          ...b.p.toArray(),
          b.p.z - r.z,
          r.y,
          b.RightToeBase.y,
          b.p.z - l.z,
          l.y,
          b.LeftToeBase.y,
          ...diff(b.RightLeg, b.p).toArray(),
          b.LeftHand.z - b.p.z,
        ]
          .map(fd)
          .join(' ')
      )
    }
  }
  return poses
}
const walk = parse('35_01'),
  run = parse('35_17'),
  sprint = parse('09_03')

// 提取右脚触地到下一次右脚触地，用左腿相差半周的样本对齐，去掉行进方向的漂移。
function sample(poses, i, side, baseline) {
  const b = poses[Math.round(i)]
  const s = side === 'Right' ? 1 : -1
  const { p, LeftUpLeg, RightUpLeg, LeftArm, RightArm } = b
  const forward = (l, r) => (s * atan2(l.z - r.z, r.x - l.x) * 180) / PI
  const roll = (l, r) => (s * atan2(r.y - l.y, r.x - l.x) * 180) / PI
  const chest = mid(b.LeftArm, b.RightArm)
  const foot = b[side + 'Foot'],
    toe = diff(b[side + 'ToeBase'], foot)
  const hand = diff(b[side + 'Hand'], b[side + 'Arm'])
  const knee = b[side + 'Leg']
  return [
    (p.x - baseline) * s,
    p.y,
    forward(LeftUpLeg, RightUpLeg),
    roll(LeftUpLeg, RightUpLeg),
    forward(LeftArm, RightArm),
    roll(LeftArm, RightArm),
    (atan2(p.z - chest.z, chest.y - p.y) * 180) / PI,
    (foot.x - baseline) * s,
    foot.y,
    foot.z - p.z,
    (atan2(toe.y, hypot(toe.x, toe.z)) * 180) / PI,
    hand.y,
    hand.z,
    knee.z - p.z,
  ]
}
function cycle(poses, from, period, n = 40) {
  const start = from - 2,
    end = from + period + 3,
    valid = (i) => i > 1 && i < poses.length - 1
  const midX = mean(poses.slice(start, end).map((b) => b.p.x))
  const x0 = mean(poses.slice(from, from + 9).map((b) => b.p.x))
  const x1 = mean(poses.slice(from + period - 6, from + period + 3).map((b) => b.p.x))
  const samples = []
  for (let j = 0; j < n; j++) {
    const t = j / n
    const hits = []
    for (let h = -4; h <= 4; h++) {
      const i = from + (t + h * 0.5) * period
      if (!valid(i - 2) || !valid(i + 2)) continue
      for (let k = -2; k <= 2; k++) {
        const baseline = midX + (x1 - x0) * 0.6 * ((i + k - from) / period - 0.5)
        hits.push(sample(poses, i + k, h % 2 ? 'Left' : 'Right', baseline))
      }
    }
    samples.push(hits[0].map((_, a) => mean(hits.map((s) => s[a]))))
  }
  const centered = [0, 2, 3, 4, 5]
  for (const col of centered) {
    const a = mean(samples.map((x) => x[col]))
    for (const row of samples) row[col] -= a
  }
  return samples
}
const steps = [
  ['walk', cycle(walk, 77, 136), 1.38],
  ['jog', cycle(run, 78, 90), 2.23],
  ['sprint', cycle(sprint, 32, 90), 2.49],
]
if (process.argv.includes('--values')) {
  for (const [name, s] of steps) {
    console.log(name, 'hip xy Y R  chest Y R B | foot xyz pitch | wrist yz | knee z')
    s.forEach((row, i) => {
      if (i % 4 === 0) console.log(i, row.map(fd).join(' '))
    })
  }
}

// 只输出周期样本，运行时无需网络，也不分发原始动作文件。
const out = [
  '// 由 bake-gait.cjs 生成，取自 CMU Graphics Lab Motion Capture Database。',
  '// 35_01 步行 · 35_17 慢跑 · 09_03 快跑。BVH 转换 Bruce Hahne。',
  '// 每行依次为髋横移、高度、髋转角、髋倾斜、胸转角、胸倾斜、胸俯仰、足 x y z、脚掌旋转、腕 y z、膝 z。',
  ...steps.map(
    ([name, rows]) =>
      'export const ' + name + '=[\n' + rows.map((p) => '  [' + p.map(fd).join(',') + ']').join(',\n') + '\n]'
  ),
]
fs.writeFileSync(path.join(__dirname, 'gaitData.ts'), out.join('\n') + '\n')
