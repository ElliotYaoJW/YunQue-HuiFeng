// GLB 只在传输时重排。gzip 内容为原长的模型、标识 YQ15、每个 bufferView 的一字节编码。
// 0 保持原样，1..64 代表字节步幅。0x80 代表按 32 位字差分，0x40 代表可精确还原的整数坐标。
const { gzipSync } = require('node:zlib')
const assert = require('node:assert/strict')

// 仅当整个流已经严格位于导出网格上时才改用整数。非网格数、负零等退回原始位模式。
// 此处不取整浮点值。法线的 Z 用 XY 预测，另存完整的差值和符号，即使不是单位向量也能还原。
function fixed(words, width) {
  const data = new Float32Array(words.buffer)
  const unit = width === 3 ? 32768 : 524288
  for (const v of data) {
    const scaled = v * unit
    if (Object.is(v, -0) || (scaled | 0) !== scaled || (width === 3 && Math.abs(scaled) > unit)) return false
  }
  for (let i = 0; i < words.length; i++) words[i] = data[i] * unit
  if (width === 3) {
    for (let i = 0; i < words.length; i += 3) {
      const x = words[i],
        y = words[i + 1],
        z = words[i + 2]
      const prediction = Math.round(Math.sqrt(Math.max(0, unit * unit - x * x - y * y)))
      words[i + 2] = (Math.abs(z) - prediction) * 2 + Number(z < 0)
    }
  }
  return true
}

// 用整数对 Float32 的原始位串做差。高低字节分开排列，符号放低位，减少高位跳变。
function wordsToColumns(block, width, onGrid) {
  const words = new Int32Array(block.length / 4)
  new Uint8Array(words.buffer).set(block)
  const exact = onGrid && fixed(words, width)
  const count = words.length / width
  for (let c = 0; c < width; c++) {
    let prev = 0
    for (let i = 0; i < count; i++) {
      const x = words[c + i * width]
      const d = (x - prev) | 0
      const z = (d << 1) ^ (d >> 31)
      const p = c * 4 * count + i
      block[p] = z
      block[p + count] = z >>> 8
      block[p + 2 * count] = z >>> 16
      block[p + 3 * count] = z >>> 24
      prev = x
    }
  }
  return 0x80 | (exact ? 0x40 : 0) | width
}

function pack(source) {
  assert(
    source.readUInt32LE(0) === 0x46546c67 && source.readUInt32LE(8) === source.length,
    'GLB 头部或长度不符'
  )
  const length = source.readUInt32LE(12)
  const doc = JSON.parse(source.subarray(20, 20 + length))
  const views = doc.bufferViews || []
  const bytes = Buffer.alloc(source.length + 4 + views.length)
  source.copy(bytes)
  bytes.write('YQ15', source.length)
  const modes = bytes.subarray(source.length + 4)
  const grid = new Set()
  for (const mesh of doc.meshes || []) {
    for (const p of mesh.primitives) {
      for (const name of ['NORMAL', 'TEXCOORD_0']) {
        const i = p.attributes[name]
        if (i !== undefined) grid.add(i)
      }
    }
  }

  function encode(ref, count, component, onGrid = false) {
    const id = ref.bufferView
    if (id === undefined || modes[id] || ref.byteOffset) return
    const view = views[id]
    const stride = view.byteLength / count
    // 交错、带偏移或外部缓冲区不需要解释。RGBA 16 位色块本身更容易被 gzip 匹配。
    if (view.byteStride || view.buffer || !Number.isInteger(stride) || stride < 1 || stride > 64) return
    const start = 28 + length + (view.byteOffset || 0)
    assert(start + view.byteLength <= source.length, 'GLB 缓冲区越界')
    const block = bytes.subarray(start, start + view.byteLength)
    if (component === 5126 && !(start % 4) && !(stride % 4)) {
      const width = stride / 4
      modes[id] = wordsToColumns(block, width, onGrid && (width === 3 || width === 2))
      return
    }
    modes[id] = stride
    let i = 0
    for (let c = 0; c < stride; c++) {
      let prev = 0
      for (let j = c; j < block.length; j += stride) {
        const x = source[start + j]
        block[i++] = x - prev
        prev = x
      }
    }
  }

  // 重复引用同一视图时只编码一次。若独立视图相互覆盖，整份模型回退到普通 gzip。
  let end = 0
  const local = views.filter((v) => !v.buffer).sort((a, b) => (a.byteOffset || 0) - (b.byteOffset || 0))
  const overlap = local.some((v) => {
    const start = v.byteOffset || 0
    if (start < end) return true
    end = start + v.byteLength
    return false
  })
  if (!overlap && !doc.buffers?.[0]?.uri) {
    for (const [index, a] of (doc.accessors || []).entries()) {
      const color = a.type === 'VEC4' && a.componentType === 5123 && a.normalized
      if (!color) encode(a, a.count, a.componentType, grid.has(index))
      if (a.sparse) {
        const { indices, values, count } = a.sparse
        encode(indices, count, indices.componentType)
        if (!color) encode(values, count, a.componentType)
      }
    }
  }
  return gzipSync(bytes, { level: 9, memLevel: 6 })
}
module.exports = { pack }
