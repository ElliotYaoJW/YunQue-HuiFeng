import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { PI, V } from './core'
import { grain } from './finish'
export const ink = 0x162638,
  gold = 0xf2be69,
  bronze = 0x945535,
  red = 0xc13321,
  wood = 0x5f3527,
  jade = 0x45bcb1,
  paper = 0xffedcb,
  pewter = 0x495561
const cache = new Map<number, T.Material>()
export function material(c: number) {
  if (!cache.has(c)) {
    const metal = c === gold || c === bronze || c === pewter
    const tex = grain(c === pewter ? 'stone' : metal ? 'brass' : c === wood ? 'oak' : 'cloth')
    cache.set(
      c,
      new T.MeshStandardMaterial({
        color: c,
        map: tex,
        bumpMap: tex,
        bumpScale: metal ? 0.008 : 0.003,
        roughness: metal ? 0.41 : 0.76,
        metalness: metal ? 0.49 : 0.035,
        emissive: c === jade ? 0x19786e : c === gold ? 0x47280a : 0,
        side: T.DoubleSide,
      })
    )
  }
  return cache.get(c)!
}
type Parent = T.Object3D
type Dye = number | T.Material
export function group(p: Parent, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  g.position.set(x, y, z)
  p.add(g)
  return g
}
export function mesh(p: Parent, g: T.BufferGeometry, c: Dye, x = 0, y = 0, z = 0) {
  const a = new T.Mesh(g, typeof c === 'number' ? material(c) : c)
  a.position.set(x, y, z)
  a.castShadow = a.receiveShadow = true
  p.add(a)
  return a
}
export function box(p: Parent, c: Dye, x: number, y: number, z: number, w: number, h: number, d: number) {
  return mesh(p, new T.BoxGeometry(w, h, d), c, x, y, z)
}
export function cyl(p: Parent, c: Dye, x: number, y: number, z: number, r: number, h: number, bot = r, n = 16) {
  return mesh(p, new T.CylinderGeometry(r, bot, h, n), c, x, y, z)
}
export function oval(p: Parent, c: Dye, x: number, y: number, z: number, w: number, h = w, d = w) {
  const a = mesh(p, new T.SphereGeometry(1, 18, 12), c, x, y, z)
  a.scale.set(w, h, d)
  return a
}
export function band(p: Parent, c: Dye, x: number, y: number, z: number, r: number, t: number, flat = true) {
  const a = mesh(p, new T.TorusGeometry(r, t, 6, 28), c, x, y, z)
  if (flat) a.rotation.x = -PI / 2
  return a
}
export function line(p: Parent, c: Dye, a: number[], r = 0.025) {
  const vs = []
  for (let i = 0; i < a.length; i += 3) vs.push(new V(a[i], a[i + 1], a[i + 2]))
  return mesh(p, new T.TubeGeometry(new T.CatmullRomCurve3(vs), vs.length * 3, r, 6, false), c)
}
export function collapse(p: T.Group) {
  const map = new Map<T.Material, T.BufferGeometry[]>()
  p.updateWorldMatrix(true, true)
  const inv = p.matrixWorld.clone().invert()
  p.traverse((m) => {
    if (!(m instanceof T.Mesh)) return
    const b = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()
    b.applyMatrix4(inv.clone().multiply(m.matrixWorld))
    if (!map.has(m.material)) map.set(m.material, [])
    map.get(m.material)!.push(b)
  })
  p.clear()
  for (const [mat, all] of map) {
    const g = mergeGeometries(all)
    if (g) mesh(p, g, mat)
    all.forEach((x) => x.dispose())
  }
  return p
}
export function seal(p: Parent, x: number, y: number, z: number, r: number, c: Dye, face = false) {
  const m = group(p, x, y, z)
  band(m, c, 0, 0, 0, r, r * 0.055, false)
  for (let i = 0; i < 8; i++) {
    const t = (i * PI) / 4,
      b = group(m)
    b.rotation.z = t
    const petal = oval(b, c, 0, r * 0.58, 0, r * 0.096, r * 0.23, r * 0.05)
    petal.rotation.z = 0.2
  }
  box(m, c, 0, 0, 0, r * 0.52, r * 0.52, 0.022).rotation.z = 0.7854
  if (face) m.rotation.x = -PI / 2
  return m
}
