// 离线版直接读内嵌字节，静态站点从同一目录取资源。两种入口共用同一套玩法。
export async function resource(source: Uint8Array | string): Promise<ArrayBuffer> {
  if (typeof source !== 'string') {
    if (
      source.buffer instanceof ArrayBuffer &&
      source.byteOffset === 0 &&
      source.byteLength === source.buffer.byteLength
    )
      return source.buffer
    return new Uint8Array(source).buffer
  }
  const reply = await fetch(source)
  if (!reply.ok) throw Error('资源载入失败 ' + reply.status + ' ' + source)
  return reply.arrayBuffer()
}

type Tables = {
  accessors?: {
    bufferView?: number
    count: number
    type: string
    componentType: number
    normalized?: boolean
  }[]
  bufferViews?: { byteOffset?: number; byteLength: number }[]
}

// 兼容上一版逐字节列差分的内嵌模型与网站文件。
function legacyModes(tables: Tables) {
  const views = tables.bufferViews || []
  const modes = new Uint8Array(views.length)
  for (const a of tables.accessors || []) {
    if (a.bufferView === undefined) continue
    if (a.type === 'VEC4' && a.componentType === 5123 && a.normalized) continue
    modes[a.bufferView] = views[a.bufferView].byteLength / a.count
  }
  return modes
}

// 字节列重组为 32 位差值后按位累加。即使跨越有符号数边界也按模 2^32 还原。
function restoreWords(words: Int32Array, temp: Uint8Array, mode: number) {
  const width = mode & 0x3f,
    count = words.length / width,
    fixed = Boolean(mode & 0x40)
  if (!Number.isInteger(count) || width > 16 || (fixed && width !== 2 && width !== 3))
    throw Error('模型坐标列不完整')
  for (let c = 0; c < width; c++) {
    let value = 0
    for (let i = 0; i < count; i++) {
      const p = c * 4 * count + i
      const z = temp[p] | (temp[p + count] << 8) | (temp[p + 2 * count] << 16) | (temp[p + 3 * count] << 24)
      value = (value + ((z >>> 1) ^ -(z & 1))) | 0
      words[i * width + c] = value
    }
  }
  if (!fixed) return
  const data = new Float32Array(words.buffer, words.byteOffset, words.length)
  const unit = width === 3 ? 32768 : 524288
  if (width === 3) {
    for (let i = 0; i < words.length; i += 3) {
      const x = words[i],
        y = words[i + 1],
        z = words[i + 2]
      const prediction = Math.round(Math.sqrt(Math.max(0, unit * unit - x * x - y * y)))
      words[i + 2] = (prediction + (z >> 1)) * (z & 1 ? -1 : 1)
    }
  }
  for (let i = 0; i < words.length; i++) data[i] = words[i] / unit
}

export async function modelData(source: Uint8Array | string): Promise<ArrayBuffer> {
  const raw = await resource(source)
  if (raw.byteLength < 12) throw Error('剑客模型资源不完整')
  const header = new DataView(raw)
  const mark = header.getUint32(0, true)
  if (mark === 0x46546c67) {
    if (header.getUint32(8, true) !== raw.byteLength) throw Error('模型长度校验失败')
    return raw
  }
  if ((mark & 65535) !== 0x8b1f) throw Error('剑客模型资源不完整')
  const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))
  const glb = await new Response(stream).arrayBuffer()
  const view = new DataView(glb)
  const size = view.getUint32(8, true)
  const length = view.getUint32(12, true)
  if (view.getUint32(0, true) !== 0x46546c67 || size > glb.byteLength || 20 + length > size)
    throw Error('模型长度校验失败')
  const tables = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, length))) as Tables
  const views = tables.bufferViews || []
  const legacy = glb.byteLength === size
  // 新版在原始 GLB 长度之后写入 YQ15 标识和每个视图的编码表，返回前去掉表尾。
  if (!legacy && (glb.byteLength !== size + 4 + views.length || view.getUint32(size, true) !== 0x35315159))
    throw Error('模型编码表错误')
  const modes = legacy ? legacyModes(tables) : new Uint8Array(glb, size + 4)
  let temp = new Uint8Array(0)
  for (const [index, v] of views.entries()) {
    const mode = modes[index]
    if (!mode) continue
    const start = 28 + length + (v.byteOffset || 0)
    if (start + v.byteLength > size) throw Error('模型缓冲区越界')
    const block = new Uint8Array(glb, start, v.byteLength)
    if (temp.length < block.length) temp = new Uint8Array(block.length)
    temp.set(block)
    if (mode & 0x80) {
      if (start % 4 || v.byteLength % 4) throw Error('模型坐标未对齐')
      restoreWords(new Int32Array(glb, start, v.byteLength / 4), temp, mode)
    } else {
      if (mode > 64 || block.length % mode) throw Error('模型字节列不完整')
      let i = 0
      for (let c = 0; c < mode; c++) {
        let value = 0
        for (let p = c; p < block.length; p += mode) block[p] = value += temp[i++]
      }
    }
  }
  return legacy ? glb : glb.slice(0, size)
}
