import { type Save } from './core'
export type Slot = 'settings' | 'main' | 'ending' | 'duel' | 'previous'
const prefix = 'yunqu.hiddenbell.v2.'
type Copy = { stamp: number; data: unknown }
export function validSave(v: unknown): v is Save {
  if (!v || typeof v !== 'object') return false
  const s = v as Save
  return (
    s.version === 2 &&
    Number.isInteger(s.stage) &&
    s.stage >= 0 &&
    s.stage <= 8 &&
    Number.isInteger(s.power) &&
    s.power >= 0 &&
    s.power <= 3 &&
    Number.isFinite(s.x) &&
    Math.abs(s.x) <= 33 &&
    Number.isFinite(s.d) &&
    s.d >= -6 &&
    s.d < 402 &&
    s.flags &&
    typeof s.flags === 'object' &&
    !Array.isArray(s.flags) &&
    Object.values(s.flags).every((a) => typeof a === 'boolean') &&
    ['story', 'normal', 'master'].includes(s.mode) &&
    [s.sec, s.best, s.parries, s.counters, s.falls, s.kills, s.ultimates].every(
      (n) => Number.isFinite(n) && n >= 0
    )
  )
}
function parse(key: Slot, input: unknown): Copy | undefined {
  const value = input as Partial<Copy>
  const record =
    value && typeof value.stamp === 'number' && Number.isFinite(value.stamp) && 'data' in value
      ? (value as Copy)
      : { stamp: 0, data: input }
  if (key === 'settings') return record.data && typeof record.data === 'object' ? record : undefined
  return validSave(record.data) ? record : undefined
}
export class Library {
  private db?: IDBDatabase
  private data = new Map<Slot, Copy>()
  private clock = 0
  persisted = true
  async open() {
    const slots: Slot[] = ['settings', 'main', 'ending', 'duel', 'previous']
    try {
      this.db = await new Promise<IDBDatabase>((ok, no) => {
        const req = indexedDB.open(prefix, 1)
        req.onupgradeneeded = () => req.result.createObjectStore('saves')
        req.onsuccess = () => ok(req.result)
        req.onerror = () => no(req.error)
        req.onblocked = () => no(Error('存档不可用'))
      })
      this.db.onversionchange = () => {
        this.db?.close()
        this.db = undefined
      }
      await Promise.all(
        slots.map(
          (key) =>
            new Promise<void>((ok) => {
              const q = this.db!.transaction('saves').objectStore('saves').get(key)
              q.onsuccess = () => {
                const row = parse(key, q.result)
                if (row) this.data.set(key, row)
                ok()
              }
              q.onerror = () => ok()
            })
        )
      )
    } catch {
      this.db = undefined
    }
    // 可能只有一个通道能持久化。总是选择时间更新的有效副本，兼容早期直接保存的对象。
    for (const key of slots) {
      try {
        const text = localStorage.getItem(prefix + key)
        const copy = text && parse(key, JSON.parse(text))
        const dbCopy = this.data.get(key)
        if (copy && (!dbCopy || dbCopy.stamp < copy.stamp)) this.data.set(key, copy)
      } catch {
        if (!this.db) this.persisted = false
      }
      this.clock = Math.max(this.clock, this.data.get(key)?.stamp || 0)
    }
  }
  get<T = Save>(key: Slot) {
    const v = this.data.get(key)
    return v ? (structuredClone(v.data) as T) : undefined
  }
  write(key: Slot, value: unknown) {
    this.clock = Math.max(this.clock + 1, Date.now())
    const copy = { stamp: this.clock, data: structuredClone(value) }
    this.data.set(key, copy)
    let local = false
    try {
      localStorage.setItem(prefix + key, JSON.stringify(copy))
      local = true
    } catch {}
    this.persisted = local || !!this.db
    try {
      if (!this.db) return
      const tx = this.db.transaction('saves', 'readwrite')
      tx.objectStore('saves').put(copy, key)
      tx.onabort = () => {
        if (!local && this.data.get(key) === copy) this.persisted = false
      }
    } catch {
      this.persisted = local
    }
  }
}
