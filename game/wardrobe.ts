import * as T from 'three'
import { createHero } from './hero'
import { strict as assert } from 'node:assert'
const { max, min, abs, round } = Math
type Mesh = T.SkinnedMesh<T.BufferGeometry, T.MeshStandardMaterial>
const point = () => new T.Vector3()
function vertices(mesh: Mesh, groups: RegExp) {
  const g = mesh.geometry,
    indices = g.getAttribute('skinIndex'),
    weight = g.getAttribute('skinWeight')
  const mask = mesh.skeleton.bones.map((b) => groups.test(b.name))
  const list = new Set<number>()
  for (let i = 0; i < indices.count; i++)
    for (let j = 0; j < 4; j++) {
      if (weight.getComponent(i, j) > 0 && mask[indices.getComponent(i, j)]) list.add(i)
    }
  return list
}
// 把衣裙和剑鞘在侧面投影到一厘米采样格中，再检查手指是否落入对应的衣料内侧。
function measure(silk: Mesh, skin: Mesh, side: number) {
  const s = side > 0 ? 'R' : 'L'
  const sheet = vertices(
    silk,
    new RegExp(
      '^(Thigh' + s + '|(?:Back)?Skirt' + s + '|(?:Back)?Hem' + s + (side < 0 ? '|Sheath' : '') + ')$'
    )
  )
  const palm = [...vertices(skin, new RegExp('^(Hand|Fingers|Mid|Ends)' + s + '$'))]
  const triangles: number[] = []
  const indices = silk.geometry.index!
  const points = Array.from({ length: silk.geometry.attributes.position.count }, point)
  for (let i = 0; i < indices.count; i += 3) {
    const a = indices.getX(i),
      b = indices.getX(i + 1),
      c = indices.getX(i + 2)
    if (!sheet.has(a) && !sheet.has(b) && !sheet.has(c)) continue
    triangles.push(a, b, c)
  }
  const used = [...new Set(triangles)]
  const stride = 124,
    grid = new Float32Array(stride * 140),
    p = point()
  return () => {
    grid.fill(0)
    for (const id of used) {
      const v = silk.getVertexPosition(id, points[id])
      v.z = 100 * v.z + 60
      v.y = 100 * v.y - 32
    }
    for (let j = 0; j < triangles.length; j += 3) {
      const a = points[triangles[j]],
        b = points[triangles[j + 1]],
        c = points[triangles[j + 2]]
      const u = b.y - a.y,
        v = b.z - a.z,
        r = c.y - a.y,
        t = c.z - a.z,
        det = u * t - v * r
      if (abs(det) < 1e-6) continue
      const top = min(139, Math.floor(max(a.y, b.y, c.y)))
      const left = max(0, Math.ceil(min(a.z, b.z, c.z))),
        right = min(stride - 1, Math.floor(max(a.z, b.z, c.z)))
      for (let y = max(0, Math.ceil(min(a.y, b.y, c.y))); y <= top; y++)
        for (let z = left; z <= right; z++) {
          const m = ((y - a.y) * t - (z - a.z) * r) / det,
            n = (u * (z - a.z) - v * (y - a.y)) / det
          if (m >= 0 && n >= 0 && m + n <= 1) {
            const i = y * stride + z
            grid[i] = max(grid[i], side * (a.x + m * (b.x - a.x) + n * (c.x - a.x)))
          }
        }
    }
    let gap = 1,
      at = ''
    for (const id of palm) {
      skin.getVertexPosition(id, p)
      const x = side * p.x,
        y = round(p.y * 100) - 32,
        z = round(p.z * 100) + 60
      if (z < 0 || z >= stride || y < 0 || y >= 140) continue
      const layer = grid[y * stride + z]
      if (layer > 0.04 && x - layer < gap) {
        gap = x - layer
        at = [x, p.y, p.z, layer].map((q) => round(q * 1000)).join('/')
      }
    }
    return { gap: round(1000 * gap), at }
  }
}
async function test() {
  const h = await createHero()
  const meshes: Record<string, Mesh> = {}
  h.root.traverse((o) => {
    const m = o as Mesh
    if (m.isSkinnedMesh) meshes[m.material.name] = m
  })
  const hand = meshes.Skin.morphTargetInfluences!
  const measures = [1, -1].map((s) => measure(meshes.Silk, meshes.Skin, s))
  assert.deepEqual(hand, [0, 0], '握剑时手指保持合拢')
  let time = 0
  for (const speed of [0, 1.62, 5.28, 1.62, 0, 1.62, 5.28, 0, 5.28, 1.62, 0, 1.62, 0]) {
    const worst = [1000, 1000],
      samples = ['', ''],
      bad = [0, 0]
    for (let i = 0; i < 97; i++) {
      time += 1 / 60
      h.update({
        time,
        dt: 1 / 60,
        action: speed ? 'run' : 'idle',
        t: 0,
        moveX: 0,
        moveZ: -1,
        speed,
        calm: true,
        sheathed: true,
        snapSheath: true,
      })
      if (i > 50) assert(hand[1] > (speed > 3 ? 0.1 : 0.95))
      measures.forEach((read, j) => {
        const { gap, at } = read()
        if (gap < 0) bad[j]++
        if (gap < worst[j]) {
          worst[j] = gap
          samples[j] = i + ' ' + at
        }
      })
    }
    console.log(speed, 'R/L min mm', worst.join(' '), '穿插', bad.join(' '))
    assert(
      worst.every((mm) => mm > 0 && mm < 1000),
      '检查手指与衣摆的间距 ' + samples.join(' | ')
    )
  }
  for (const [from, to] of [
    [1.62, 0],
    [1.62, 5.28],
    [5.28, 1.62],
    [5.28, 0],
  ]) {
    const worst = [1000, 1000],
      counts = [0, 0],
      details = ['', '']
    const step = (speed: number) => {
      time += 1 / 60
      h.update({
        time,
        dt: 1 / 60,
        action: speed ? 'run' : 'idle',
        t: 0,
        moveX: 0,
        moveZ: -1,
        speed,
        calm: true,
        sheathed: true,
        snapSheath: true,
      })
    }
    for (let k = 0; k < 28; k++) {
      for (let n = 0; n < 55 + 2 * k; n++) step(from)
      for (let i = 0; i < 20; i++) {
        step(to)
        measures.forEach((read, j) => {
          const { gap, at } = read()
          if (gap < 0) counts[j]++
          if (gap < worst[j]) {
            worst[j] = gap
            details[j] = k + '#' + i + ' ' + at
          }
        })
      }
    }
    console.log('transition', from, to, worst, counts)
    assert(
      worst.every((mm) => mm > 0 && mm < 1000),
      '走跑切换时手指进入衣摆 ' + details.join(' | ')
    )
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
