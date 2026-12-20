// Node 24，独立验证传输器。仅测试缓冲区与模式选择，不把合成边界样例送进渲染器。
const fs = require('node:fs')
const assert = require('node:assert/strict')
const { gzipSync, gunzipSync } = require('node:zlib')
const { modelData } = require('./resources.ts')
const { pack } = require('./pack-model.cjs')
let seed = 48211
const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0)
const bytes = (arr) => Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength)
const align = (n) => (n + 3) & ~3
function fixture(n, option) {
  const views = [],
    accessors = [],
    parts = []
  let end = 0
  function add(data, fields = {}) {
    const i = views.push({ buffer: 0, byteOffset: end, byteLength: data.byteLength, ...fields }) - 1
    parts.push(bytes(data), Buffer.alloc(align(data.byteLength) - data.byteLength))
    end += align(data.byteLength)
    return i
  }
  const positions = new Uint32Array(3 * n)
  const normals = new Float32Array(3 * n)
  const uvs = new Float32Array(2 * n)
  const colors = new Uint16Array(4 * n)
  for (let j = 0; j < n * 3; j++) {
    positions[j] = rand()
    normals[j] = ((rand() % 65537) - 32768) / 32768
    if (j < n * 2) uvs[j] = ((rand() % 16777215) - 8388607) / 524288
  }
  positions.set([0x80000000, 0x7fffffff, 0x00000001])
  normals.set([-1, 1, -1])
  uvs.set([-4096, 4095])
  if (option === 'offgrid') {
    normals[0] = 0.1
    uvs[0] = Math.PI
  }
  if (option === 'negative') {
    normals[0] = -0
    uvs[0] = -0
  }
  if (option === 'extreme') {
    normals[0] = 1.0001
    uvs[0] = 4096
  }
  const pos = add(positions),
    normal = add(normals),
    uv = add(uvs)
  const attributes = { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2, COLOR_0: 3 }
  accessors.push({ bufferView: pos, componentType: 5126, type: 'VEC3', count: n })
  accessors.push({ bufferView: normal, componentType: 5126, type: 'VEC3', count: n })
  accessors.push({ bufferView: uv, componentType: 5126, type: 'VEC2', count: n })
  accessors.push({ bufferView: add(colors), componentType: 5123, type: 'VEC4', count: n, normalized: true })
  const bones = (n % 79) + 1
  const matrix = new Uint32Array(bones * 16)
  for (let j = 0; j < matrix.length; j++) matrix[j] = rand()
  accessors.push({ bufferView: add(matrix), componentType: 5126, type: 'MAT4', count: bones })
  const sparseCount = Math.ceil(n / 5)
  const Ids = n <= 256 ? Uint8Array : n <= 65536 ? Uint16Array : Uint32Array
  const ids = Ids.from({ length: sparseCount }, (_, i) => i * 5)
  const sparse = {
    count: sparseCount,
    indices: { componentType: n <= 256 ? 5121 : n <= 65536 ? 5123 : 5125, bufferView: add(ids) },
    values: { bufferView: add(positions.subarray(0, sparseCount * 3)) },
  }
  accessors.push({ componentType: 5126, type: 'VEC3', count: n, sparse })
  const interleaved = add(new Uint8Array(16 * n), { byteStride: 16 })
  accessors.push({ componentType: 5126, type: 'VEC3', count: n, bufferView: interleaved })
  accessors.push({ componentType: 5126, type: 'SCALAR', count: n, bufferView: interleaved, byteOffset: 12 })
  accessors.push({ ...accessors[0] })
  const image = add(Uint8Array.from({ length: 423 }, () => rand()))
  const doc = {
    asset: { version: '2.0' },
    accessors,
    bufferViews: views,
    buffers: [{ byteLength: end }],
    meshes: [{ primitives: [{ attributes }, { attributes }] }],
    images: [{ bufferView: image }],
  }
  if (option === 'overlap') views[1].byteOffset = 0
  if (option === 'external') doc.buffers[0].uri = 'actual.bin'
  const j = Buffer.from(JSON.stringify(doc))
  const jl = align(j.length)
  const src = Buffer.alloc(28 + jl + end)
  src.write('glTF')
  src.writeUInt32LE(2, 4)
  src.writeUInt32LE(src.length, 8)
  src.writeUInt32LE(jl, 12)
  src.write('JSON', 16)
  src.fill(32, 20, 20 + jl)
  j.copy(src, 20)
  src.writeUInt32LE(end, 20 + jl)
  src.write('BIN\0', 24 + jl)
  Buffer.concat(parts).copy(src, 28 + jl)
  return src
}
async function roundTrip(source) {
  const copy = Buffer.from(source)
  const packed = pack(source)
  const padded = Buffer.concat([Buffer.alloc(7), packed, Buffer.alloc(17)])
  const restored = Buffer.from(await modelData(padded.subarray(7, 7 + packed.length)))
  assert(restored.equals(copy), '模型存在字节差异')
  assert(source.equals(copy), '打包改写了输入')
  assert(padded.subarray(7, 7 + packed.length).equals(packed), '解包改写了输入')
  return packed
}
;(async () => {
  const path = process.argv[2] || 'hero.glb'
  const src = fs.readFileSync(path)
  const packed = await roundTrip(src)
  assert(pack(src).equals(packed), '重复构建不一致')
  assert(src.equals(Buffer.from(await modelData(src))))
  console.log('GLB', src.length, '→', packed.length, '→ 完整一致')
  let cases = 0
  for (const n of [1, 2, 3, 4, 7, 31, 33, 127, 255, 256, 257, 3071, 65537])
    for (const mode of ['grid', 'offgrid', 'negative', 'extreme', 'overlap', 'external']) {
      const input = fixture(n, mode)
      const frame = gunzipSync(await roundTrip(input))
      const tags = frame.subarray(input.length + 4)
      if (['overlap', 'external'].includes(mode)) assert(frame.subarray(0, input.length).equals(input))
      else {
        assert.equal(tags[0], 0x83)
        assert.equal(tags[1], mode === 'grid' ? 0xc3 : 0x83)
        assert.equal(tags[2], mode === 'grid' ? 0xc2 : 0x82)
        assert.equal(tags[3], 0)
        assert.equal(tags[4], 0x90)
        assert.equal(tags[5], n <= 256 ? 1 : n <= 65536 ? 2 : 4)
        assert.equal(tags[6], 0x83)
        assert.equal(tags[7], 0)
        assert.equal(tags[8], 0)
      }
      cases++
    }
  console.log('随机二进制、负零、非网格、极值、变骨骼与稀疏/交错/重叠视图', cases, '组通过')
  const tiny = fixture(3, 'grid')
  const frame = gunzipSync(pack(tiny))
  for (const b of [
    packed.subarray(0, 19),
    src.subarray(0, 20),
    Buffer.alloc(3),
    gzipSync(frame.subarray(0, frame.length - 1)),
  ]) {
    await assert.rejects(() => modelData(b))
  }
  frame[tiny.length + 4] = 255
  await assert.rejects(() => modelData(gzipSync(frame)))
  console.log('5 组损坏数据均已拒绝')
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
