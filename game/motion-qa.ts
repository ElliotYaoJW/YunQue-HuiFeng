import { createHero } from './hero'
import { floor } from './core'
import { footing } from './footing'
import { v } from './poses'
import { strict as assert } from 'node:assert'
const { abs } = Math
async function run() {
  const h = await createHero()
  const bone = (n: string) => h.root.getObjectByName(n)!
  const p = (n: string) => bone(n).getWorldPosition(v())
  let t = 0
  function step(s: number, sheathed: boolean, action = s ? 'run' : 'idle', at = 0) {
    t += 1 / 60
    h.update({ action, dt: 1 / 60, t: at, time: t, speed: s, sheathed, calm: sheathed, moveX: 0, moveZ: -1 })
  }
  for (const speed of [0, 1.62, 5.28]) {
    for (let i = 0; i < 80; i++) step(speed, true)
    const coord = (n: string) =>
      p(n)
        .toArray()
        .map((j) => Math.round(j * 1000))
        .join('/')
    const arm = (s: string) => {
      const u = p('Upper' + s).sub(p('Fore' + s)),
        l = p('Hand' + s).sub(p('Fore' + s))
      return Math.round(180 - (u.angleTo(l) * 180) / Math.PI)
    }
    const duration = speed === 0 ? 1 : speed < 2 ? 53 : 36
    let shoulders = 0,
      asym = 0,
      feet = 0,
      normal = 0
    for (let i = 0; i < duration; i++) {
      step(speed, true)
      if (i % 5 === 0)
        console.log(
          speed,
          i,
          coord('UpperR'),
          coord('ForeR'),
          coord('HandR'),
          coord('HandL'),
          arm('R'),
          arm('L'),
          coord('FootR')
        )
      const gait = p('FootR').z - p('FootL').z,
        wrists = p('HandR').z - p('HandL').z
      shoulders = Math.max(shoulders, Math.max(Math.abs(p('ForeR').x), Math.abs(p('ForeL').x)))
      asym += arm('L') - arm('R')
      feet += Math.abs(gait * wrists)
      normal += gait * wrists
    }
    console.log(
      'm/s',
      speed,
      'elbow max x',
      shoulders.toFixed(3),
      'arm mean difference',
      Math.round(asym / duration),
      'foot/hand',
      +(normal / feet).toFixed(3)
    )
    assert(Number.isFinite(shoulders))
    if (speed) assert(normal / feet < -0.7)
  }
  for (const speed of [1.62, 5.28]) {
    for (const [x, d, yaw] of [
      [-11, 79, 0],
      [-10, 133, 0],
      [-9, 93, Math.PI],
      [-9, 85, Math.PI / 2],
      [0, 363, 0],
      [0, 374, 0],
    ]) {
      const offsets: number[] = [],
        heights: number[] = [],
        steps: number[] = []
      for (let i = 0; i < (60 * 12) / speed; i++) {
        t += 1 / 60
        const nx = x - (Math.sin(yaw) * speed * i) / 60,
          nd = d + (Math.cos(yaw) * speed * i) / 60
        h.root.position.set(nx, floor(nx, nd), -nd)
        h.root.rotation.y = yaw
        h.update({
          time: t,
          dt: 1 / 60,
          speed,
          action: 'run',
          t: 0,
          moveX: 0,
          moveZ: -1,
          sheathed: true,
          calm: true,
          terrain: footing(nx, nd, yaw),
        })
        if (i < 50) continue
        const soles = ['R', 'L'].map((s) =>
          Math.min(
            ...[0.063, -0.193].map((z) => {
              const foot = bone('Foot' + s).localToWorld(v(0, -0.105, z))
              return foot.y - floor(foot.x, -foot.z)
            })
          )
        )
        offsets.push(Math.min(...soles))
        heights.push(p('Head').y - h.root.position.y)
        if (heights.length > 1) steps.push(abs(heights[heights.length - 2] - heights[heights.length - 1]))
      }
      assert(Math.min(...offsets) > -0.006, '鞋底穿入坡面')
      if (speed === 1.62) {
        assert(Math.max(...offsets) < 0.006, '走斜坡失去支撑')
        assert(Math.max(...steps) < 0.018, '上下坡突然跳动')
      }
      console.log(
        speed,
        d,
        'floor mm',
        Math.round(1000 * Math.min(...offsets)),
        Math.round(1000 * Math.max(...offsets)),
        'head movement',
        Math.round(1000 * (Math.max(...heights) - Math.min(...heights))),
        'max Δmm',
        Math.round(1000 * Math.max(...steps))
      )
    }
  }
  h.root.position.set(0, 0, 0)
  h.root.rotation.y = 0
  for (const action of ['light1', 'parry', 'heavy', 'dodge', 'charge']) {
    for (let i = 0; i < 75; i++) step(0, true)
    let min = 5,
      movement = 0,
      prev = h.tip.getWorldPosition(v())
    for (let i = 0; i < 20; i++) {
      step(0, false, action, i / 20)
      const p = h.tip.getWorldPosition(v())
      if (i < 7) {
        min = Math.min(min, p.y)
        movement = Math.max(movement, p.distanceTo(prev))
      }
      prev = p
    }
    console.log('draw', action, min.toFixed(3), 'tip step', movement.toFixed(3))
  }
}
run()
