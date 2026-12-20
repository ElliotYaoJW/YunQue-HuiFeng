import { Journey } from './journey'
import { V, PI, clamp, dist, delta, face, labels, type Effect } from './core'
import { tells } from './combat'
import { World } from './render'
import { Compass, goal } from './guide'
export const el = (id: string) => document.getElementById(id)!
const set = (id: string, val: string) => {
  const n = el(id)
  if (n.textContent !== val) n.textContent = val
}
const bar = (id: string, val: number) => {
  el(id).style.width = (100 * clamp(val)).toFixed(2) + '%'
}
type Pop = { p: V; t: number; text: string; c: string; big: boolean; drift: number }
const gold = '#ffe4a6',
  aqua = '#a7fff1'
const petal =
  '<svg viewBox="0 0 28 25" aria-hidden="true"><path d="M12 22C18 14 6 18 2 11Q3 7 6 7Q5 3 11 3L14 9L15 3Q23 1 24 7L26 10C20 18 16 12 12 22Z" stroke="currentColor" stroke-width="1.5"/><path d="M12 22Q18 15 8 7M14 17Q18 10 21 6M14 17Q13 12 5 10M14 17L16 9M15 16Q20 11 24 10" stroke="#311e12" fill="none" stroke-width=".85"/></svg>'
function swordMeter(power: number) {
  const leaves = el('leaves')
  if (leaves.dataset.power === String(power)) return
  leaves.dataset.power = String(power)
  leaves.hidden = power < 0
  leaves.setAttribute('aria-label', '剑势 ' + Math.max(0, power) + ' / 3')
  leaves.innerHTML =
    power < 0
      ? ''
      : [1, 2, 3].map((i) => '<i class="' + (i <= power ? 'active' : '') + '">' + petal + '</i>').join('')
  el('keys').classList.toggle('full', power === 3)
  el('keys').classList.toggle('unarmed', power < 0)
}
export class Hud {
  compass = new Compass()
  translate(text: string) {
    const M = this.M
    return text.replace(/W A S D|Shift|空格|[QEFRC]/g, (token) =>
      token === 'W A S D'
        ? [M.up, M.leftward, M.down, M.rightward].join(' ')
        : M[
            (
              { Shift: 'run', Q: 'heal', E: 'use', F: 'parry', R: 'ult', C: 'cycle', 空格: 'dodge' } as Record<
                string,
                string
              >
            )[token]
          ] || token
    )
  }
  canvas = el('markers') as HTMLCanvasElement
  ctx = this.canvas.getContext('2d')!
  pops: Pop[] = []
  talk = 0
  zone = 0
  note = 0
  w = 0
  h = 0
  scale = 1
  fps = false
  showKeys = true
  fx = 1
  M: Record<string, string> = {}
  reset() {
    this.talk = this.zone = this.note = 0
    this.pops = []
  }
  event(e: Effect) {
    if (e.what === 'cut') {
      this.talk = this.zone = 0
      this.pops = []
    }
    if (e.what === 'region') {
      this.zone = e.life || 3
      const n = el('place')
      n.firstElementChild!.textContent = e.text!
      n.lastElementChild!.textContent = e.sub || ''
    }
    if (['story', 'hint', 'phase'].includes(e.what)) {
      this.talk = e.life || 3.5
      const n = el('talk')
      n.firstElementChild!.textContent = this.translate(e.text || '')
      n.lastElementChild!.textContent = this.translate(e.sub || '')
    }
    if (e.what === 'save') this.note = 1.9
    if (e.what === 'contact' && e.at) {
      const b = e.style === 'break',
        c = e.style === 'armor'
      this.pops.push({
        p: e.at.clone(),
        t: 0,
        text: (b ? '破甲  ' : '') + e.amount,
        c: b ? gold : c ? '#f7c36e' : '#ffffff',
        big: b || e.style === 'heavy',
        drift: (Math.random() - 0.5) * 96,
      })
    }
  }
  proj(p: V, w: World, add = 0) {
    const c = p.clone()
    c.y += add
    c.project(w.cam)
    return { x: (c.x + 1) * 0.5 * this.w, y: (1 - c.y) * 0.5 * this.h, back: c.z > 1 || c.z < -1 }
  }
  marker(pos: V, w: World, g: Journey, main: boolean, label: string, height = 1.85) {
    const d = dist(g.pos, pos)
    if (!main && d > 27) return
    const q = this.proj(pos, w, height)
    const c = this.ctx,
      k = this.scale
    const out = q.back || q.x < 30 || q.x > this.w - 30 || q.y < 32 || q.y > this.h - 48
    if (!main && out) return
    c.save()
    c.shadowColor = '#081726'
    c.shadowBlur = 5
    if (out) {
      const a = delta(face(g.pos, pos), g.camYaw)
      const x = this.w * 0.5 + this.w * 0.44 * Math.sin(a),
        y = this.h * 0.48 - this.h * 0.29 * Math.cos(a)
      c.translate(x, y)
      c.rotate(a)
      c.fillStyle = gold
      c.beginPath()
      c.moveTo(0, -15 * k)
      c.lineTo(-9 * k, 7 * k)
      c.lineTo(0, 3 * k)
      c.lineTo(9 * k, 7 * k)
      c.closePath()
      c.fill()
      c.rotate(-a)
    } else c.translate(q.x, q.y)
    c.scale(k, k)
    if (!out) {
      const s = main ? 9 : 6
      c.save()
      c.translate(0, 2 * sin(g.time * 3))
      c.rotate(PI / 4)
      c.strokeStyle = main ? gold : aqua
      c.lineWidth = 1.7
      c.fillStyle = '#102732bc'
      c.fillRect(-s, -s, s * 2, s * 2)
      c.strokeRect(-s, -s, s * 2, s * 2)
      c.fillStyle = main ? gold : aqua
      c.fillRect(-s * 0.42, -s * 0.42, s * 0.84, s * 0.84)
      c.restore()
    }
    c.font = 'bold 13px Microsoft YaHei'
    c.textAlign = 'center'
    c.fillStyle = main ? '#ffedbc' : aqua
    const text = out || (main && d > 9) ? Math.ceil(d) + ' m' : label
    if (text) {
      c.lineWidth = 3
      c.strokeStyle = '#10273598'
      c.strokeText(text, 0, -17)
      c.fillText(text, 0, -17)
    }
    c.restore()
  }
  draw(g: Journey, w: World, dt: number) {
    const width = window.innerWidth,
      height = window.innerHeight,
      c = this.ctx
    if (this.w !== width || this.h !== height) {
      this.w = width
      this.h = height
      const ratio = Math.min(1.6, devicePixelRatio)
      this.canvas.width = width * ratio
      this.canvas.height = height * ratio
      c.scale(ratio, ratio)
      this.scale = clamp(width / 1300, 0.84, 1.34)
    }
    c.clearRect(0, 0, this.w, this.h)
    el('game').classList.toggle('cinema', !!g.scene)
    el('cutscene').hidden = !g.scene
    if (g.scene) {
      const [at, title, phrase] = g.scene.caption,
        n = el('subtitle')
      n.classList.toggle('fin', g.scene.id === 'end' && at > 3)
      n.classList.toggle('low', g.scene.id === 'water' || g.scene.id === 'return')
      n.style.opacity = String(clamp((g.scene.age - at) * 4) * clamp((1 - g.scene.u) * 12))
      n.firstElementChild!.textContent = title
      n.lastElementChild!.textContent = phrase
      set('skip', this.M.use + '　跳过')
      return
    }
    this.talk -= dt
    this.zone -= dt
    this.note -= dt
    el('talk').hidden = this.talk <= 0 || g.dead
    el('talk').style.opacity = String(clamp(this.talk * 3))
    el('place').hidden = this.zone <= 0 || !!g.boss
    el('place').style.opacity = String(clamp(this.zone * 2))
    el('keys').hidden = !this.showKeys
    el('injury').style.opacity = String(w.fx.red * 0.65 + clamp((26 - g.health) / 170))
    el('light').style.opacity = String(w.fx.flare ? w.fx.power * 0.24 : 0)
    el('vignette').style.opacity = String(0.72 + w.fx.dark * 0.24)
    set('health', g.health + ' / 100')
    bar('hp', g.health / 100)
    set('medicine', (this.M.heal || 'Q') + '  药囊 × ' + g.meds)
    swordMeter(g.f.smith ? g.power : -1)
    const route = goal(g)
    set('location', g.zone)
    set('task', route.name)
    set('extra', this.translate(route.info))
    el('game').classList.toggle('battle', !!g.fighting)
    el('game').classList.toggle('peace', g.s >= 7)
    set('perf', this.fps ? Math.round(w.fps) + ' FPS' : '')
    set('record', this.note > 0 ? '◆ 已保存' : '')
    el('combo').hidden = g.streak < 3
    set('hits', String(g.streak))
    const focus = g.boss
    el('boss').hidden = !focus?.alive
    if (focus?.alive) {
      const beast = focus.kind === 'boss'
      el('boss').classList.toggle('knots', beast)
      el('boss').classList.toggle('broken', focus.phase === 2)
      el('boss').classList.toggle('untied', g.special)
      set('chief', labels[focus.kind])
      bar('bossLife', focus.life / focus.max)
      bar('bossArmor', focus.armor / (focus.amax || 1))
      const exposed = focus.exposed || focus.state === 'stagger'
      const wrist =
        (focus.phase === 2 || focus.broken ? focus.side : g.arm || g.nearArm(focus)) === 1 ? '左腕' : '右腕'
      const prompt =
        focus.state === 'bow'
          ? '换势中　剑势保留'
          : exposed
            ? '斩绳　' + Math.max(0, focus.duration - focus.timer).toFixed(1) + ' 秒'
            : '甲势 ' + Math.ceil(focus.armor)
      set(
        'phase',
        beast
          ? g.special
            ? '最后一剑'
            : (focus.phase === 1 ? '壹  ·  裂甲' : '贰  ·  断索') +
              '　' +
              prompt +
              (g.focus && !exposed ? '　' + wrist : '')
          : focus.kind === 'smith'
            ? '甲势 ' + Math.ceil(focus.armor)
            : '故人之约'
      )
    }
    const item = g.interact,
      guide = el('guide')
    guide.hidden = !item && !g.special
    if (item || g.special)
      set(
        'guide',
        g.special
          ? dist(g.pos, g.boss!.pos) < 4.65
            ? '左键　·　斩断绳芯'
            : '靠近守兽的前爪'
          : (this.M.use || 'E') + '　·　' + this.translate(item!.name)
      )
    const cue = g.counterTarget
      ? '回锋  ·  左键'
      : g.parryWon > 0
        ? '反斩  ·  右键'
        : g.launchT > 0
          ? '追击  ·  左键'
          : g.action === 'charge'
            ? g.age > 0.45
              ? '开山  ·  松开右键'
              : '蓄 力'
            : g.lesson?.last || ''
    el('cue').hidden = !cue || g.special
    set('cue', cue)
    el('game').classList.toggle('practice', !!g.lesson)
    if (!g.fighting && !item && !g.pendingTravel && g.eventLock <= 0 && !g.trainingRing)
      this.marker(this.compass.next(g), w, g, true, '', 2)
    if (g.special && g.boss) this.marker(g.wrist(g.boss), w, g, true, '', 0.45)
    for (const item of g.options) {
      if (dist(item.at, route.p) > 1.1 && g.interact !== item)
        this.marker(item.at, w, g, false, item.name.split(' · ')[0], 2.48)
    }
    for (const e of g.enemies) {
      if (!e.alive || g.special) continue
      const isBoss = e.kind === 'boss',
        sz = this.scale,
        locked = g.focus === e
      const pos = e.pos.clone()
      pos.y += e.height
      const q = this.proj(pos, w, isBoss ? 3.82 : e.kind === 'smith' ? 3.15 : e.kind === 'shade' ? 2.23 : 2.32)
      const tell = tells[e.state] && e.timed < 0.65
      if (!q.back && q.x >= 0 && q.x <= width) {
        c.save()
        c.translate(q.x, clamp(q.y, height * 0.15, height * 0.85))
        c.scale(sz, sz)
        c.font = 'bold 13px Microsoft YaHei'
        c.textAlign = 'center'
        c.shadowColor = '#040d12'
        c.shadowBlur = 4
        const col = e.state === 'crush' ? '#ff7655' : '#ffe6a9'
        if (e !== focus) {
          c.fillStyle = '#081827df'
          c.fillRect(-44, 0, 88, 7)
          c.fillStyle = '#ed754e'
          c.fillRect(-43, 1, (86 * e.life) / e.max, 4)
          if (e.armor > 0) {
            c.fillStyle = gold
            c.fillRect(-43, 7, (86 * e.armor) / e.amax, 2)
          }
          c.fillStyle = '#fff4d3'
          c.fillText(
            e.kind === 'post'
              ? e.amax
                ? '甲势 ' + Math.ceil(e.armor) + ' / ' + e.amax
                : '木人 · 无伤'
              : labels[e.kind],
            0,
            -6
          )
        }
        if (tell) {
          c.font = 'bold 16px Microsoft YaHei'
          c.fillStyle = col
          c.strokeStyle = '#271411c9'
          c.lineWidth = 3
          const immediate = (0.65 - e.timed) * e.duration <= 0.164 * g.window
          const canHear = e.state === 'sweep' || e.state === 'pounce'
          const parry = this.showKeys && immediate && canHear
          if (parry) c.fillStyle = '#a8fff0'
          const t = parry
            ? this.M.parry + ' · 听刃'
            : e.state === 'crush'
              ? '危 · 压顶'
              : e.state === 'wave'
                ? e.phase === 2
                  ? '双波'
                  : '钟波'
                : tells[e.state]
          const y = e === focus ? 27 : -26
          c.strokeText(t, 0, y)
          c.fillText(t, 0, y)
        }
        if (locked && !isBoss) {
          c.strokeStyle = '#fff9d5'
          c.lineWidth = 1.6
          c.translate(0, 24)
          c.rotate(0.785)
          c.strokeRect(-5, -5, 10, 10)
        }
        c.restore()
        if (locked && isBoss) {
          const which = e.phase === 2 || e.broken ? e.side : g.arm || g.nearArm(e)
          const v = which === 1 ? w.mainBoss.left : w.mainBoss.right
          const wrist = this.proj(v.getWorldPosition(new V()), w, 0.19)
          c.save()
          c.translate(wrist.x, wrist.y)
          c.scale(sz, sz)
          c.rotate(PI / 4)
          c.strokeStyle = which === e.glow ? '#ffdb76' : '#f9f1dd'
          c.shadowColor = '#47180b'
          c.shadowBlur = 3
          c.lineWidth = 1.72
          c.strokeRect(-6, -6, 12, 12)
          if (which === e.glow) {
            const k = 10 + sin(g.time * 5)
            c.lineWidth = 0.88
            c.strokeRect(-k, -k, k * 2, k * 2)
          }
          c.restore()
        }
      } else this.marker(pos, w, g, true, '')
    }
    // 流火逼近时按弹道而非直线距离提示，飞偏或弹回的火球不提示。
    if (this.showKeys)
      for (const shot of g.shots) {
        if (shot.back) continue
        const dx = g.pos.x - shot.pos.x,
          dz = g.pos.z - shot.pos.z
        const eta = (dx * shot.vel.x + dz * shot.vel.z) / Math.max(0.1, shot.vel.lengthSq())
        const side = Math.hypot(dx - eta * shot.vel.x, dz - eta * shot.vel.z)
        if (eta < 0.05 || eta > 0.47 || side > 0.86) continue
        const p = this.proj(shot.pos, w)
        if (p.back) continue
        const open = eta < 0.096 + 0.152 * g.window
        c.save()
        c.translate(p.x, p.y)
        c.scale(this.scale, this.scale)
        c.strokeStyle = open ? '#affff3' : '#ffe9a2'
        c.lineWidth = open ? 2.4 : 1.45
        const r = 16 + 48 * clamp((eta - 0.1) / 0.39)
        c.beginPath()
        c.arc(0, 0, r, 0, PI * 2)
        c.stroke()
        c.font = 'bold 16px Microsoft YaHei'
        c.textAlign = 'center'
        c.fillStyle = c.strokeStyle
        c.shadowBlur = 4
        c.shadowColor = '#100d04'
        c.fillText(this.M.parry + '  听刃', 0, -r - 9)
        c.restore()
      }
    this.pops = this.pops.filter((m) => {
      m.t += dt
      if (m.t > 0.65) return false
      const q = this.proj(m.p, w),
        t = m.t / 0.65
      if (!q.back) {
        c.save()
        c.translate(q.x + 26 + t * m.drift, q.y - 19 - 64 * Math.sqrt(t))
        c.scale(this.scale, this.scale)
        c.globalAlpha = clamp(3 - 3 * t)
        c.fillStyle = m.c
        c.font = 'bold italic ' + (m.big ? 30 : 21) + 'px Georgia, KaiTi'
        c.lineWidth = 3
        c.strokeStyle = '#261500aa'
        c.strokeText(m.text, 0, 0)
        c.fillText(m.text, 0, 0)
        c.restore()
      }
      return true
    })
  }
}
const sin = Math.sin
