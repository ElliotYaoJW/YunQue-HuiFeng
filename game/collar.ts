import * as T from 'three'
import { createHero } from './hero'
import { acts } from './core'

// 在胸腔局部空间对最上面一圈领口逐点做径向检测。负数表示皮肤外缘超出领口。
const probe = (side: number) => {
  const points = []
  for (let j = 0; j <= 22; j++) {
    const a = (0.199 + ((Math.PI - 0.199) * j) / 22) * side
    const s = Math.sin(a),
      c = Math.cos(a)
    const f = Math.min(1, Math.max(0, (c + 0.26) / 1.26))
    const pinch = 1
    const rear = Math.min(1, Math.max(0, (-c - 0.4) / 0.54))
    const lift = Math.min(1, Math.max(0, (0.94 - c) / 1.56))
    points.push(
      new T.Vector3(
        s * (0.057 - 0.0044 * pinch),
        1.482 - 0.007 * c - 0.0028 * pinch + 0.014 * lift * lift * (3 - 2 * lift),
        -c * 0.056 + 0.0068 * pinch * f * f * (3 - 2 * f) + 0.0035 * pinch * rear * rear * (3 - 2 * rear)
      )
    )
  }
  return points
}
async function main() {
  const { root, update } = await createHero()
  const neck = root.getObjectByName('FaceLayer') as T.SkinnedMesh
  const chest = root.getObjectByName('Chest')!
  const topo = neck.geometry
  const src = topo.getAttribute('position')
  const map: number[] = []
  const active: number[] = []
  for (let i = 0; i < src.count; i++) {
    const y = src.getY(i)
    if (y > 1.397 && y < 1.555) {
      map[i] = active.length
      active.push(i)
    }
  }
  const index = topo.getIndex()!,
    triangles: number[] = []
  for (let i = 0; i < index.count; i += 3) {
    const t = [0, 1, 2].map((j) => map[index.getX(i + j)])
    if (t.every((k) => k !== undefined)) triangles.push(...t)
  }
  const points = active.map(() => new T.Vector3())
  const ray = new T.Ray(),
    hit = new T.Vector3()
  const collar = [...probe(1), ...probe(-1)]
  const cloth = root.getObjectByName('SilkLayer') as T.SkinnedMesh
  const silk = cloth.geometry.getAttribute('position') as T.BufferAttribute
  const v = new T.Vector3()
  const ring = collar.map((q) => {
    let best = Infinity,
      index = -1
    for (let i = 0; i < silk.count; i++) {
      const d = v.fromBufferAttribute(silk, i).distanceTo(q)
      if (d < best) {
        best = d
        index = i
      }
    }
    if (best > 0.0001) throw new Error('未匹配领缘顶点 ' + index + ' ' + best)
    return index
  })
  const m = new T.Matrix4(),
    n = new T.Matrix4()
  for (const action of ['idle', 'walk', 'run', 'fast', 'push', ...Object.keys(acts), 'shatter', 'charge']) {
    let min = 500,
      side = -1,
      time = 0,
      misses = 0
    for (let j = -24; j <= 60; j++) {
      const moving = action === 'walk' || action === 'run' || action === 'fast'
      const speed =
        action === 'walk'
          ? 1.62
          : action === 'run'
            ? 5.28
            : action === 'fast'
              ? 7
              : action === 'push'
                ? 3.6
                : 0
      const act = j < 0 && !moving ? 'idle' : moving ? 'run' : action
      update({
        action: act,
        time: (j + 24) / 60,
        dt: 1 / 60,
        t: Math.max(0, j / 60),
        speed,
        calm: true,
        sheathed: moving,
        snapSheath: true,
      })
      if (j < 0 || j % 3) continue
      root.updateMatrixWorld(true)
      m.copy(chest.matrixWorld).invert().multiply(neck.matrixWorld)
      n.makeTranslation(0, 1.18, 0).multiply(m)
      for (let k = 0; k < active.length; k++) neck.getVertexPosition(active[k], points[k]).applyMatrix4(n)
      for (let k = 0; k < collar.length; k++) {
        const c = cloth.getVertexPosition(ring[k], v).applyMatrix4(n)
        ray.origin.set(0, c.y, 0)
        ray.direction.copy(c).sub(ray.origin)
        const len = ray.direction.length()
        ray.direction.normalize()
        let r = 0
        for (let i = 0; i < triangles.length; i += 3) {
          const a = points[triangles[i]],
            b = points[triangles[i + 1]],
            q = points[triangles[i + 2]]
          if (c.y < Math.min(a.y, b.y, q.y) || c.y > Math.max(a.y, b.y, q.y)) continue
          if (ray.intersectTriangle(a, b, q, false, hit)) r = Math.max(r, hit.distanceTo(ray.origin))
        }
        if (!r) misses++
        const width = (len - r) * 1000
        if (width < min) {
          min = width
          side = k
          time = j / 60
        }
      }
    }
    if (min < 0 || misses > 0)
      throw new Error(action + ' 领缘间距 ' + min + ' mm, 未命中 ' + misses + ' 个点')
    console.log(action, min.toFixed(1) + 'mm', 'side', side, 't', time, 'misses', misses)
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
