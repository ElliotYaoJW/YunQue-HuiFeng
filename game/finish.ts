import * as T from 'three'
const { sin, cos, PI } = Math

type Paint = (ctx: CanvasRenderingContext2D, w: number, h: number) => void
export function painted(w: number, h: number, draw: Paint, tile = false) {
  const b = document.createElement('canvas')
  b.width = w
  b.height = h
  const c = b.getContext('2d')!
  draw(c, w, h)
  const t = new T.CanvasTexture(b)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  if (tile) t.wrapS = t.wrapT = T.RepeatWrapping
  return t
}
function noise(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
type Kind = 'oak' | 'brass' | 'cloth' | 'stone'
const masters = new Map<Kind, T.CanvasTexture>()
export function grain(key: Kind) {
  if (masters.has(key)) return masters.get(key)!
  const r = noise(707)
  const texture = painted(
    512,
    512,
    (c, w, h) => {
      c.fillStyle = key === 'brass' ? '#dfddd8' : '#f2ebe0'
      c.fillRect(0, 0, w, h)
      if (key === 'oak') {
        for (let i = 0; i < 690; i++) {
          const v = r() * 511,
            offset = r() * PI * 2
          c.beginPath()
          c.lineWidth = 0.31 + r() ** 4 * 4.53
          c.strokeStyle = 'rgba(48,19,6,' + (0.024 + 0.18 * r()) + ')'
          for (let j = 0; j <= 128; j++) {
            const x = j * 4,
              u = (2 * PI * j) / 128,
              t = sin(u * 3 + v * 0.069) + 0.424 * sin(u * 4 + v * 0.023)
            const y = v + 1.5 * cos(8 * u + offset) + 4.42 * t + 0.97 * cos(u * 15 + t)
            if (j) c.lineTo(x, y)
            else c.moveTo(x, y)
          }
          c.stroke()
        }
      } else if (key === 'cloth') {
        for (let i = 0; i < 256; i++) {
          c.fillStyle = i % 8 === 0 ? '#9c9289' : '#c9c2b6'
          c.fillRect(i * 2, 0, 0.51, h)
          c.fillRect(0, i * 2, w, 0.54)
        }
        c.strokeStyle = '#ab9a86'
        c.lineWidth = 1.65
        for (let x = 0; x <= 512; x += 128)
          for (let y = 0; y <= 512; y += 128) {
            for (let n = 0; n < 3; n++) {
              c.beginPath()
              c.arc(x, y, 24 + n * 8, PI * 0.2, PI * 1.96)
              c.arc(x + 32, y + 12, 12 + n * 2, 0, PI * 1.92, true)
              c.stroke()
            }
          }
      } else {
        for (let i = 0; i < 1200; i++) {
          const x = r() * 512,
            y = r() * 512,
            s = r() ** 6 * 38 + 2
          const g = c.createRadialGradient(x, y, 0, x, y, s)
          g.addColorStop(0, key === 'brass' && i % 4 === 0 ? '#3567603d' : '#20161237')
          g.addColorStop(1, '#21150200')
          c.fillStyle = g
          c.fillRect(x - s, y - s, s * 2, s * 2)
        }
        for (let i = 0; i < 800; i++) {
          const x = r() * 512,
            y = r() * 512
          c.beginPath()
          c.moveTo(x, y)
          c.lineTo(x + 31 * r() ** 4, y + r() * 10 - 6)
          c.lineWidth = 0.3 + r() * 0.6
          c.strokeStyle = i % 2 ? '#fff8ce6c' : '#17171761'
          c.stroke()
        }
      }
      const pixels = c.getImageData(0, 0, w, h)
      for (let i = 0; i < pixels.data.length; i += 4) {
        const n = (r() - 0.5) * (key === 'cloth' ? 13 : 34)
        for (let j = 0; j < 3; j++) pixels.data[i + j] += n
      }
      c.putImageData(pixels, 0, 0)
    },
    true
  )
  masters.set(key, texture)
  return texture
}
export function notice() {
  const tex = painted(896, 630, (c, w, h) => {
    const r = noise(812)
    const background = c.createRadialGradient(w * 0.52, h * 0.46, 20, w * 0.5, h * 0.5, w * 0.62)
    background.addColorStop(0, '#ffe7b7')
    background.addColorStop(0.78, '#e1c79f')
    background.addColorStop(1, '#997144')
    c.fillStyle = background
    c.fillRect(0, 0, w, h)
    for (let i = 0; i < 43000; i++) {
      c.fillStyle = i % 3 ? '#41250e16' : '#fff3c733'
      c.fillRect(w * r(), h * r(), r() * 4, r() * 2)
    }
    c.strokeStyle = '#82522d'
    c.lineWidth = 4
    c.strokeRect(27, 27, w - 54, h - 54)
    c.lineWidth = 1.5
    c.strokeRect(37, 37, w - 74, h - 74)
    c.textAlign = 'center'
    c.fillStyle = '#703320'
    c.font = 'bold 54px STKaiti,KaiTi,serif'
    c.fillText('雲　闕　城　告', w * 0.5, 115)
    c.fillRect(115, 147, 666, 2)
    c.font = 'bold 122px STKaiti,KaiTi,serif'
    c.fillStyle = '#301f1a'
    c.fillText('兩 聲 撤', w * 0.5, 294)
    c.fillText('三 聲 歸', w * 0.5, 453)
    c.fillStyle = '#664635'
    c.font = '38px STKaiti,KaiTi,serif'
    c.fillText('避　至　渡　口　　候　鐘　而　還', w * 0.5, 546)
    c.translate(788, 387)
    c.rotate(0.086)
    c.fillStyle = '#ac3c25'
    c.fillRect(-45, -72, 89, 146)
    c.lineWidth = 2
    c.strokeStyle = '#ffdda8'
    c.strokeRect(-39, -66, 77, 134)
    c.font = 'bold 47px KaiTi,serif'
    c.fillStyle = '#ffe7b0'
    c.fillText('守', 0, -10)
    c.fillText('鐘', 0, 46)
  })
  return new T.MeshStandardMaterial({ map: tex, roughness: 0.86, side: T.DoubleSide })
}
export function inscription(title: string, lit: boolean) {
  const map = painted(288, 720, (c, w, h) => {
    c.drawImage(grain('stone').image, 0, 0, w, h)
    c.fillStyle = lit ? '#0c252ce6' : '#2a1819f2'
    c.fillRect(0, 0, w, h)
    const g = c.createLinearGradient(0, 72, 0, 658)
    g.addColorStop(0, '#f1b464')
    g.addColorStop(0.4, '#fff1c7')
    g.addColorStop(0.7, '#dfb066')
    g.addColorStop(1, '#a36c3e')
    c.fillStyle = g
    c.strokeStyle = g
    c.lineWidth = 3
    c.strokeRect(17, 16, 254, 688)
    c.strokeRect(26, 25, 236, 670)
    c.font = 'bold 144px STKaiti,KaiTi,serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    for (let i = 0; i < title.length; i++) c.fillText(title[i], w / 2, 202 + 165 * i)
    for (const y of [72, 648]) {
      c.save()
      c.translate(144, y)
      c.rotate(PI * 0.25)
      c.strokeRect(-17, -17, 34, 34)
      c.fillRect(-8, -8, 16, 16)
      c.restore()
    }
  })
  return new T.MeshStandardMaterial({
    map,
    emissiveMap: map,
    emissive: 0xd5ac73,
    emissiveIntensity: 0.23,
    roughness: 0.49,
    metalness: 0.26,
  })
}
