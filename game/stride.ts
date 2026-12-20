import { createHero } from './hero'
import { v } from './poses'
import { Vector3 } from 'three'
import { strict as assert } from 'node:assert'
const { abs, hypot } = Math
type Foot = { plant: Vector3; left: number }
function pct(a: number[], p: number) {
  a = a.filter(Number.isFinite).sort((a, b) => a - b)
  return Math.round(1000 * a[Math.floor(p * (a.length - 1))]) / 1000
}
async function run() {
  const h = await createHero()
  const bone = (n: string) => h.root.getObjectByName(n)!
  const p = (n: string) => bone(n).getWorldPosition(v())
  for (const [speed, nx, nz] of [
    [1.62, 0, -1],
    [4.12, 0, -1],
    [5.28, 0, -1],
    [3.4, 1, 0],
    [2.91, 0, 1],
  ]) {
    for (const fps of [30, 60, 120]) {
      const started = h.stepCount,
        dt = 1 / fps
      const perFoot: Record<string, Foot> = {}
      let floating = 0,
        dual = 0
      const soles: number[] = [],
        landings: number[] = [],
        torso: number[] = [],
        ankle: number[] = [],
        knee: number[] = [],
        blade: number[] = []
      for (let n = 0; n <= fps * 5; n++) {
        const t = n * dt
        h.root.position.set(speed * t * nx, 0, speed * t * nz)
        h.update({ action: 'run', t: 0, speed, moveX: nx, moveZ: nz, dt, time: t })
        if (n < fps) continue
        torso.push(p('Head').y)
        blade.push(h.tip.getWorldPosition(v()).y)
        for (const s of ['R', 'L']) {
          const foot = bone('Foot' + s)
          const heel = foot.localToWorld(v(0, -0.105, 0.063)),
            toe = foot.localToWorld(v(0, -0.105, -0.193))
          const sole = heel.y > toe.y ? toe : heel
          const plant = sole,
            prev = perFoot[s]
          perFoot[s] = { plant, left: sole === toe ? 1 : 0 }
          if (prev && prev.left === perFoot[s].left && prev.plant.y < 0.013 && plant.y < 0.013)
            landings.push(hypot(plant.z - prev.plant.z, plant.x - prev.plant.x) * fps)
          soles.push(sole.y)
          const hip = p('Thigh' + s),
            k = p('Calf' + s),
            a = p('Foot' + s)
          knee.push(180 - (k.clone().sub(hip).angleTo(k.clone().sub(a)) * 180) / Math.PI)
          ankle.push(a.y)
          assert(Number.isFinite(sole.y) && Number.isFinite(a.x))
        }
        if (Math.min(...soles.slice(-2)) > 0.006) {
          floating++
          if (process.argv.includes('--feet') && speed === 1.62)
            console.log('lost', fps, n, ...soles.slice(-2).map((x) => Math.round(x * 1000)))
        }
        if (Math.max(...soles.slice(-2)) < 0.006) dual++
        if (
          process.argv.includes('--trace') &&
          n >= 1.5 * fps &&
          n <= fps * 2.5 &&
          speed === 1.62 &&
          fps === 60 &&
          n % 3 === 0
        )
          console.log('trace', n, ...soles.slice(-2).map((x) => Math.round(x * 1000)))
      }
      if (speed === 1.62) assert.equal(floating, 0, '平地行走应始终有一只脚支撑')
      assert(pct(soles, 0) > -0.008)
      assert(pct(blade, 0) > 0.1, '行走时剑尖应在地面以上')
      console.log(
        [
          speed,
          nx,
          nz,
          fps,
          'steps',
          h.stepCount - started,
          'sole min median',
          pct(soles, 0),
          pct(soles, 0.5),
          'sole slip p50,85',
          pct(landings, 0.5),
          pct(landings, 0.85),
          'float%',
          Math.round((floating * 25) / fps),
          '2feet%',
          Math.round((dual * 25) / fps),
          'stance%',
          Math.round((soles.filter((y) => y < 0.013).length / soles.length) * 100),
          'head Δ',
          +(pct(torso, 1) - pct(torso, 0)).toFixed(3),
          'knee',
          pct(knee, 0),
          pct(knee, 1),
          'blade min',
          pct(blade, 0),
        ].join(' ')
      )
    }
  }
}
run()
