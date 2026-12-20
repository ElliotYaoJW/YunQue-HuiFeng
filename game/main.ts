import { World, type Graphic } from './render'
import { Gallery } from './gallery'
import { loadHero } from './hero'
import { Journey } from './journey'
import { Hud, el } from './hud'
import { allowed, tales, goal, chart } from './guide'
import { Sound } from './audio'
import { Library } from './library'
import {
  fresh,
  face,
  clamp,
  adventureTime,
  chapterNames,
  difficulties,
  type Effect,
  type Input,
  type Save,
  type Difficulty,
} from './core'
const hud = new Hud(),
  sound = new Sound(),
  lib = new Library()
const defaults = {
  up: 'KeyW',
  leftward: 'KeyA',
  down: 'KeyS',
  rightward: 'KeyD',
  run: 'ShiftLeft',
  use: 'KeyE',
  heal: 'KeyQ',
  parry: 'KeyF',
  dodge: 'Space',
  ult: 'KeyR',
  lock: 'KeyL',
  cycle: 'KeyC',
  left: 'KeyJ',
  right: 'KeyK',
}
const titles = {
  up: '前进',
  leftward: '左移',
  down: '后退',
  rightward: '右移',
  run: '切换走跑',
  use: '互动',
  heal: '疗伤',
  parry: '听刃',
  dodge: '闪避',
  ult: '绝技',
  lock: '锁定目标',
  cycle: '切换目标 / 护腕',
  left: '轻击备选',
  right: '重击备选',
}
type Key = keyof typeof defaults
const fallback = {
  alwaysRun: false,
  master: 67,
  music: 44,
  sens: 100,
  echo: 85,
  bokeh: true,
  shake: true,
  shine: true,
  shots: true,
  bells: true,
  reverse: false,
  perf: false,
  shortcuts: true,
  autoLock: true,
  rich: true,
  quality: 'auto' as Graphic,
  keys: { ...defaults },
}
let opts = structuredClone(fallback),
  bind: Key | undefined
let w: World,
  g: Journey,
  page = 'boot',
  loaded = false,
  active = false,
  playing = false,
  stopAt = 0,
  last = 0,
  acc = 0,
  capture = false
const mouse = new Set<string>(),
  pressed = new Set<string>()
const stage = el('world') as HTMLCanvasElement
let gallery: Gallery
let tableau: Journey,
  rolling = false
const scrub = el('scrub') as HTMLInputElement
const label = (op: string, t: string) => {
  const b = document.querySelector('#gallery button[data-do="' + op + '"]')
  if (b && b.textContent !== t) b.textContent = t
}
function galleryLabels() {
  const poses: Record<string, string> = {
    idle: '待机',
    walk: '步行',
    shuttle: '折返',
    run: '疾行',
    shatter: '破甲',
    heavy: '开山',
    dodge: '闪避',
    counter: '回锋',
    ult: '归鸣',
    pounce: '扑山',
    wave: '震钟',
    crush: '压顶',
    stagger: '跪伏',
  }
  label('close', gallery.viewA ? '全身' : '近景')
  label('pose', '招式 · ' + poses[gallery.pose])
  label('spin', gallery.auto ? '停止旋转' : '旋转')
  label('crack', ['护腕 · 完整', '护腕 · 左裂', '护腕 · 右裂', '护腕 · 双裂'][gallery.broken])
  label('still', gallery.paused ? '继续' : '定格')
  label('turnaround', gallery.pose === 'shuttle' ? '结束折返' : '折返')
  label('sideways', gallery.pose === 'walk' ? '侧看疾跑' : '侧看步行')
  label('pace', ({ 1: '常速', 0.5: '半速', 0.25: '四分之一速' } as Record<number, string>)[gallery.rate])
  el('advance').hidden = !gallery.paused || gallery.target === 'bell'
}
function closeTake() {
  if (w?.moment?.replay) w.moment.stop()
  el('take').hidden = true
  el('gallery').classList.remove('showtake', 'clean')
  el('viewhelp').textContent = '按住拖动旋转　·　滚轮缩放　·　右键拖动升降　·　H 隐藏界面'
}
async function openTake() {
  page = 'loading'
  w.inspect(true)
  el('coverload').hidden = true
  el('gallery').hidden = true
  if (!loaded) {
    el('coverload').hidden = false
    await status('赴鸣钟台 · 破甲一瞬')
    await w.build(status)
    loaded = true
  }
  // 单独创建一份战斗，不共用主线进度或音效回调。
  tableau = new Journey(fresh(), () => {}, true)
  tableau.f.bell = tableau.f.shade = true
  w.draw(tableau, 0.016)
  w.moment.start(1, true)
  w.moment.time = 0.54
  rolling = false
  el('gallery').classList.add('showtake')
  el('take').hidden = el('gallery').hidden = false
  el('viewhelp').textContent = '拖动画面转动镜头　·　滚轮缩放　·　拖动时间轴逐帧查看　·　H 隐藏或显示界面'
  document
    .querySelectorAll('.gallerytabs button')
    .forEach((n) => n.classList.toggle('on', n.getAttribute('data-do') === 'scene'))
  label('reverse', '左腕')
  label('roll', '慢放')
  el('coverload').hidden = true
  page = 'scene'
  last = now()
}
function drawTake(dt: number) {
  const m = w.moment
  if (rolling) {
    const prev = m.time
    m.time = Math.min(1.178, prev + dt * 0.37)
    if (prev < 0.201 && m.time >= 0.201) m.sound()
    if (m.time >= 1.178) {
      rolling = false
      label('roll', '重放')
    }
  }
  scrub.value = String(Math.round(m.time * 1000))
  el('takeTime').textContent = scrub.value + ' ms'
  m.draw(tableau, w.mainBoss, 0)
}
function exhibit(who: 'sword' | 'beast' | 'bell') {
  closeTake()
  page = 'gallery'
  w.inspect(true)
  gallery.switch(who)
  galleryLabels()
  el('who').textContent = who === 'sword' ? '归城剑客' : who === 'beast' ? '负钟兽' : '云阙古钟'
  el('details').textContent =
    who === 'sword'
      ? '以一柄长剑，问一城回音。'
      : who === 'beast'
        ? '赤索缠身，仍记得护住城门。'
        : '两声催人去，第三声唤人归。'
  el('turnaround').hidden = who !== 'sword'
  el('sideways').hidden = who !== 'sword'
  el('pace').hidden = who === 'bell'
  el('crack').hidden = who !== 'beast'
  el('pose').hidden = who === 'bell'
  document
    .querySelectorAll('.gallerytabs button')
    .forEach((n) => n.classList.toggle('on', n.getAttribute('data-do') === who))
}
async function galleryOpen() {
  page = 'loading'
  el('coverload').hidden = false
  el('title').hidden = true
  if (!w) {
    w = new World(stage)
    apply()
  }
  if (!gallery) gallery = new Gallery(w)
  await status('展卷 · 观物阁')
  await gallery.build()
  exhibit('sword')
  el('gallery').hidden = false
  el('coverload').hidden = true
  page = 'gallery'
  last = now()
}
const nextPaint = () =>
  new Promise<void>((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok())))
const now = () => performance.now() / 1000
function status(t: string) {
  el('loading').textContent = t
  return nextPaint()
}
function error(e: any) {
  console.error(e)
  el('error').textContent =
    '暂时无法载入古城\n' + (e?.message || e) + '\n请用启用图形加速的 Chrome 或 Edge 打开此文件。'
  el('error').hidden = false
  pointerOff()
}
window.addEventListener('error', (e) => error(e.error || e.message))
window.addEventListener('unhandledrejection', (e) => error(e.reason))
const keyText = (key: string) =>
  key === 'Space'
    ? '空格'
    : key === 'ShiftLeft'
      ? 'Shift'
      : key === 'ShiftRight'
        ? '右 Shift'
        : key.replace('Key', '').replace('Digit', '')
function apply() {
  const M: Record<string, string> = {}
  for (const [k, v] of Object.entries(opts.keys)) M[k] = keyText(v)
  hud.M = M
  hud.showKeys = opts.shortcuts
  hud.fps = opts.perf
  const free = (code: string) => !Object.values(opts.keys).includes(code)
  el('pauseTip').innerHTML =
    '<span>' +
    (free('KeyM') ? 'M 行迹　' : '') +
    (free('KeyZ') ? 'Z 引路　' : '') +
    '</span>Tab 剑谱　Esc 暂停'
  el('keys').innerHTML = [
    [M.run, opts.alwaysRun ? '缓行' : '疾行'],
    ['左键', '连斩'],
    ['右键', '重斩'],
    [M.dodge, '闪避'],
    [M.parry, '听刃'],
    [M.ult, '绝技'],
    ['中键', '锁定'],
  ]
    .map(([k, v]) => '<span><kbd>' + k + '</kbd>' + v + '</span>')
    .join('')
  if (w) {
    if (w.quality !== opts.quality || !loaded) w.setQuality(opts.quality)
    w.fx.shake = opts.shake
    w.fx.flare = opts.shine
    w.denseParticles = opts.rich
    w.syncQuality()
    w.film.bokeh = opts.bokeh
    w.echoStrength = opts.echo / 85
    w.moment.enabled = opts.shots
    w.moment.sound = () => sound.event({ what: 'shatter' })
  }
  sound.volume(opts.master / 100, opts.music / 100)
}
function pointer() {
  if (document.pointerLockElement === stage || !stage.requestPointerLock) return
  try {
    const ret = stage.requestPointerLock()
    if (ret)
      ret.catch(() => {
        capture = false
      })
  } catch {
    capture = false
  }
}
function pointerOff() {
  capture = false
  if (document.pointerLockElement) document.exitPointerLock()
}
function clear() {
  pressed.clear()
  mouse.clear()
  if (g) {
    g.move.set(0, 0, 0)
    g.pressed = false
    g.queued = undefined
  }
}
function captureChanged() {
  if (document.pointerLockElement === stage) {
    capture = true
    if (!playing && page !== 'loading') pointerOff()
  } else {
    const was = capture
    capture = false
    if (was && playing && !g.dead && !g.complete) menu('pause')
  }
}
document.addEventListener('pointerlockchange', captureChanged)
function event(e: Effect) {
  if (e.what === 'save') {
    if (!g.trial) {
      lib.write('main', g.checkpoint)
      if (g.s === 8) lib.write('ending', g.checkpoint)
      if (g.s === 6 && g.f.tablet) lib.write('duel', g.checkpoint)
      if (!lib.persisted) {
        hud.event({ what: 'hint', text: '无法写入浏览器存档', sub: '本次游玩可在当前窗口内重试。' })
        return
      }
    }
  }
  if (e.what === 'death') stopAt = now() + 1.45
  if (e.what === 'complete') stopAt = now() + 0.16
  if (opts.autoLock && e.what === 'phase' && e.text === '最后一剑' && g.boss) g.focus = g.boss
  if (e.what === 'battle' && opts.autoLock && !g.focus) g.focus = g.boss || g.closest(24, true)
  if (e.what === 'defeat' && g.focus === e.source && opts.autoLock) g.focus = g.closest(20, true)
  if (e.what === 'hint' && opts.bells && g.f.bell && g.restored && g.d < 90) sound.bell(587, 0.034)
  if (w && g) w.effect(e, g)
  hud.event(e)
  if (!(w?.moment.active && e.what === 'contact' && e.style === 'break')) {
    let pan = 0
    if (w && g && e.at) {
      const right = w.cam.matrixWorld.elements,
        dx = e.at.x - g.pos.x,
        dz = e.at.z - g.pos.z
      pan = (dx * right[0] + dz * right[2]) / Math.max(3, Math.hypot(dx, dz))
    }
    sound.event(e, !!g?.f.bell && opts.bells, pan)
  }
}
function gameFrom(data: Save, duel = false) {
  hud.reset()
  const initial: Effect[] = []
  g = new Journey(data, (e) => initial.push(e), duel)
  g.emit = event
  initial.forEach(event)
  if (duel) g.story('鸣钟台 · 负钟兽', '轻重连斩破甲，空格闪避，R 绝技。击破腕甲后攻击赤绳。', 5.8)
  else if (data.stage === 0 && !data.flags.board)
    g.story('钟楼空悬。', 'W A S D 移动，按住 Shift 切换走跑。靠近告示按 E。', 6)
  else g.area(g.s)
  stopAt = 0
  acc = 0
  active = true
  last = now()
}
async function start(data: Save, trial = false, write = false, tracking?: Journey['tracking']) {
  if (page === 'loading') return
  page = 'loading'
  el('coverload').hidden = false
  el('overlay').hidden = el('title').hidden = true
  el('game').hidden = true
  clear()
  pointer()
  void sound.unlock().catch(() => {})
  try {
    if (!loaded) {
      await status('铺开画卷')
      if (!w) w = new World(stage)
      apply()
      await w.build(status)
      loaded = true
    }
    gameFrom(data, trial)
    if (tracking && allowed(g, tracking)) g.tracking = tracking
    if (write) lib.write('main', data)
    w.draw(g, 0.016)
    w.draw(g, 0.016)
    w.prepare()
    await Promise.all([nextPaint(), w.firstFrame()])
    resume(false)
    if (document.hidden) menu('pause')
  } catch (e) {
    error(e)
  }
}
function resume(lock = true) {
  page = 'play'
  el('coverload').hidden = el('overlay').hidden = el('title').hidden = true
  el('game').hidden = false
  playing = true
  last = now()
  clear()
  if (lock) pointer()
  if (sound.ctx?.state === 'suspended') void sound.unlock()
}
function home() {
  el('entry').removeAttribute('inert')
  if (w) w.inspect(false)
  closeTake()
  el('gallery').hidden = true
  clear()
  pointerOff()
  active = playing = false
  page = 'title'
  el('title').hidden = false
  el('game').hidden = el('coverload').hidden = el('overlay').hidden = true
  const data = lib.get('main')
  const btn = document.querySelector<HTMLElement>('[data-do=continue]')!
  btn.hidden = !data
  if (data) el('saveLabel').textContent = chapterNames[data.stage]
  document.querySelector<HTMLElement>('[data-do=epilogue]')!.hidden = !lib.get('ending')
  document
    .querySelectorAll('#entry button')
    .forEach((b) =>
      b.classList.toggle('primary', b.getAttribute('data-do') === (data ? 'continue' : 'start'))
    )
}
const button = (op: string, text: string, primary = false) =>
  '<button data-do="' + op + '"' + (primary ? ' class="primary"' : '') + '>' + text + '</button>'
const pair = (left: string, right: string) => '<div class="pair">' + left + right + '</div>'
const row = (name: string, text: string) =>
  '<div class="row"><b>' + name + '</b><span>' + text + '</span></div>'
function menu(which: string) {
  playing = false
  page = which
  bind = undefined
  clear()
  pointerOff()
  el('overlay').hidden = false
  const back = button('back', '返回')
  el('panel').classList.toggle('journal', page === 'journal')
  let html = ''
  if (page === 'pause') {
    const side = [
      ['boat', '纸船靠岸'],
      ['bell', '余音未歇'],
      ['shade', '旧友过招'],
    ]
      .map(([a, b]) => (g.f[a] ? '◆ ' : '◇ ') + b)
      .join('　')
    html =
      '<h2>暂歇</h2><p>' +
      difficulties[g.saved.mode] +
      '　·　' +
      g.zone +
      '　 /　' +
      adventureTime(g.saved.sec) +
      '<br>' +
      g.objective +
      '　' +
      hud.translate(g.extra) +
      '</p>' +
      (g.trial ? '' : '<small>' + side + '</small>') +
      button('resume', '继续游玩', true) +
      pair(button('manual', '剑术谱'), button('journal', '行迹与支线')) +
      pair(button('prefs', '音画与操作'), button('retry', '重回检查点')) +
      pair(button('full', '切换全屏'), button('exit', '返回主菜单'))
  } else if (page === 'manual') {
    html =
      '<h2>剑术谱</h2><p>左为鼠标左键，右为鼠标右键。前两剑斩出后即可接闪避，重斩落下后需要收势。</p>' +
      [
        [
          '行走',
          [hud.M.up, hud.M.leftward, hud.M.down, hud.M.rightward].join(' ') +
            ' 移动，按住 ' +
            hud.M.run +
            ' 切换走跑，交战时加快步伐',
        ],
        ['穿云', '左 → 左 → 左　·　直刺追身'],
        ['回澜', '左 → 右　·　环斩解围'],
        ['挑月', '左 → 左 → 右　·　轻敌浮空'],
        ['追云落', '挑空后左键追击，右键落斩'],
        ['开山', '按住右键至剑脊亮起，松开蓄斩'],
        ['回锋', hud.M.dodge + ' 精准闪避后按左键，影随剑至'],
        ['听刃', hud.M.parry + ' 迎击爪刃或火球，成功后右键反斩'],
        ['万壑归鸣', '装上剑镡后攒满三片剑势，按 ' + hud.M.ult],
        ['疗伤', hud.M.heal + ' 恢复气血，抵达检查点补足药囊'],
        [
          '探索',
          hud.M.use +
            ' 互动' +
            (!Object.values(opts.keys).includes('KeyM') ? '，M 查看行迹与支线' : '') +
            (!Object.values(opts.keys).includes('KeyZ') ? '，Z 转向下一个路标' : ''),
        ],
        ['视角', '鼠标或方向键转向，中键或 ' + hud.M.lock + ' 锁定，滚轮调距离'],
        ['换目标', hud.M.cycle + ' 切换对手，守兽战可选左右腕，发光处削甲更快'],
        ['檐上落斩', '听风廊末段向下坡时，右键凌空劈落'],
      ]
        .map((r) => row(r[0], r[1]))
        .join('') +
      '<p>连斩第三式、回锋、听刃、蓄力重斩可积蓄剑势。橙弧合拢时可以听刃。压顶的红圈不可格挡，远离或闪过。没有鼠标锁定时也可用方向键和 ' +
      hud.M.left +
      '、' +
      hud.M.right +
      ' 出剑。</p>' +
      back
  } else if (page === 'journal') {
    const target = goal(g)
    const list = tales
      .map(([k, n, t, r]) => {
        const available = allowed(g, k)
        const current = g.tracking === k
        return (
          '<section class="tale"><h3>' +
          (g.f[k] ? '◆ ' : '◇ ') +
          n +
          '</h3><p>' +
          t +
          '</p><small>' +
          r +
          '</small>' +
          (available ? button('track-' + k, current ? '取消追踪' : '追踪此处', current) : '') +
          '</section>'
        )
      })
      .join('')
    html =
      '<div class="atlas"><div>' +
      chart(g) +
      '<small>● 当前位置　　 ◇ 追踪目标</small></div><div><h2>古城行迹</h2>' +
      '<h3>' +
      target.name +
      '</h3><p>' +
      hud.translate(target.info) +
      '</p>' +
      list +
      '<p>' +
      (g.trial
        ? '剑碑再战不影响主线进度。'
        : g.f.tablet
          ? '剑碑已启，归城前无法折返。'
          : '两条路可以回走。抵达剑碑后，可循左边木梯返回银杏街。') +
      '</p>' +
      back +
      '</div></div>'
  } else if (page === 'prefs') {
    const select = (n: string, v: string, name: string) =>
      '<option value="' + n + '"' + (v === n ? ' selected' : '') + '>' + name + '</option>'
    const range = (n: 'master' | 'music' | 'sens' | 'echo', s: string) =>
      '<label>' +
      s +
      '<input type="range" data-opt="' +
      n +
      '" min="' +
      (n === 'sens' ? 20 : 0) +
      '" max="' +
      (n === 'sens' ? 210 : 100) +
      '" value="' +
      opts[n] +
      '"></label>'
    const toggle = (n: keyof typeof opts, s: string) =>
      '<label>' +
      s +
      '<input type="checkbox" data-opt="' +
      n +
      '"' +
      (opts[n] ? ' checked' : '') +
      '></label>'
    html =
      '<h2>音画与操作</h2><label>画面<select data-opt="quality">' +
      select('auto', opts.quality, '自动适配') +
      select('high', opts.quality, '精细') +
      select('low', opts.quality, '流畅') +
      '</select></label>' +
      range('master', '总音量') +
      range('music', '配乐') +
      range('sens', '转向灵敏度') +
      range('echo', '剑影浓度') +
      toggle('bokeh', '远景虚化') +
      toggle('alwaysRun', '探索时默认跑步') +
      toggle('reverse', '反转纵向') +
      toggle('shake', '镜头冲击') +
      toggle('shine', '冲击闪光') +
      toggle('rich', '密集粒子') +
      toggle('shots', '破甲特写') +
      toggle('bells', '回锋发铃和声') +
      toggle('autoLock', '遇敌自动锁定') +
      toggle('shortcuts', '底部按键提示') +
      toggle('perf', '显示帧率') +
      button('keys', '自定义按键') +
      back
  } else if (page === 'keys') {
    html =
      '<h2>键位</h2><p>点选后按新键，若有重复则交换。Esc 取消。</p>' +
      Object.entries(titles)
        .map(
          ([k, t]) =>
            '<label>' + t + '<button class="bind" data-bind="' + k + '">' + hud.M[k] + '</button></label>'
        )
        .join('') +
      button('resetKeys', '恢复默认键位') +
      button('prefs', '返回')
  } else if (page === 'start' || page === 'duel') {
    const prev = lib.get('main')
    html =
      '<h2>' +
      (page === 'duel' ? '剑碑再战' : '踏入古城') +
      '</h2><p>' +
      (page === 'duel'
        ? '单独挑战负钟兽，已备好剑势与三次疗伤。不会改写你的主线存档。'
        : prev
          ? '新旅程将启用新的进度。当前检查点会保留为上一份旅程。'
          : '孤身入城，寻回消失的第三声钟。') +
      '</p>' +
      button('story', '游历　·　更宽松的闪避与听刃') +
      button('normal', '侠行　·　标准剑战', true) +
      button('master', '问剑　·　更强攻势与更短判定') +
      (page === 'start' && lib.get('previous') ? button('restore', '换回上一份旅程') : '') +
      back
  } else if (page === 'death') {
    html =
      '<h2>剑心未折</h2><p>' +
      (g.s === 6
        ? '斜向穿过扑击，再用回锋削甲。双波之间收住重剑，压顶时撤出红圈。'
        : '观察出手前的停顿。听刃可以弹开火球，空格可以朝任意方向闪避。') +
      '</p>' +
      button('retry', '重试　·　补齐药囊', true) +
      (g.saved.mode === 'story' ? '' : button('easier', '切换游历难度重试')) +
      button('home', '返回主菜单')
  } else if (page === 'complete') {
    html =
      '<h2>' +
      (g.trial ? '解缚 · 剑碑再战' : '空楼闻钟　·　终') +
      '</h2><p>' +
      (g.trial ? '铜甲碎尽，守兽重获自由。' : '最后一艘渡船靠岸。长街上，再次传来碗碟的轻响。') +
      '</p>' +
      row('行程', adventureTime(g.saved.sec) + '　' + difficulties[g.saved.mode]) +
      row('最佳连斩', String(g.saved.best)) +
      row('回锋 / 听刃', g.saved.counters + ' / ' + g.saved.parries) +
      row('万壑归鸣', g.saved.ultimates + ' 次') +
      (g.trial ? '' : row('古城逸事', g.score + ' / 3')) +
      button('again', '再战负钟兽', true) +
      button('home', '返回主菜单')
  } else if (page === 'exit')
    html =
      '<h2>离开古城？</h2><p>' +
      (g.trial ? '剑碑再战不会影响主线。' : '已完成的检查点会保留，当前战斗会重置。') +
      '</p>' +
      button('home', '确认离开') +
      back
  el('panel').innerHTML = html
  el('panel').scrollTop = 0
}
function back() {
  if (page === 'keys') {
    menu('prefs')
    return
  }
  if (page === 'pause') resume()
  else if (active && !g.dead && !g.complete) menu('pause')
  else home()
}
function restart(easier = false) {
  const save = structuredClone(g.checkpoint)
  save.falls = g.saved.falls + Number(g.dead)
  save.sec = g.saved.sec
  if (easier) save.mode = 'story'
  if (!g.trial && g.s < 7 && g.dead) lib.write('main', save)
  void start(save, g.trial, false, g.tracking)
}
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button')
  if (!b) return
  if (b.dataset.bind) {
    bind = b.dataset.bind as Key
    b.textContent = '按键…'
    return
  }
  const op = b.dataset.do
  if (!op || page === 'loading') return
  void sound.unlock().catch(() => {})
  sound.event({ what: 'tick' })
  if (op.startsWith('track-') && page === 'journal') {
    const tag = tales.find(([k]) => k === op.slice(6))?.[0]
    if (tag && allowed(g, tag)) {
      g.tracking = g.tracking === tag ? undefined : tag
      resume()
      if (!g.focus && !g.battle) g.camYaw = face(g.pos, hud.compass.next(g))
      g.show(
        g.tracking ? '追踪 · ' + tales.find(([k]) => k === tag)![1] : '已恢复主线引导',
        goal(g).info,
        2.5
      )
    }
    return
  }
  if (op === 'gallery') {
    galleryOpen().catch(error)
    return
  }
  if (page === 'gallery' || page === 'scene') {
    if (op === 'home') home()
    if (op === 'sword' || op === 'beast' || op === 'bell') exhibit(op)
    if (op === 'scene' && page === 'gallery') {
      openTake().catch(error)
      return
    }
    if (page === 'scene') {
      const m = w.moment
      if (op === 'roll') {
        if (m.time >= 1.177) m.time = 0
        rolling = !rolling
        label('roll', rolling ? '定格' : '慢放')
      }
      if (op === 'reverse') {
        m.side = 3 - m.side
        label('reverse', m.side === 1 ? '左腕' : '右腕')
      }
      if (op === 'original') {
        m.orbit = m.lift = 0
        m.zoom = 1
      }
      if (op === 'hide') el('gallery').classList.add('clean')
      return
    }
    if (op === 'close') gallery.closeup()
    if (op === 'spin') gallery.auto = !gallery.auto
    if (op === 'crack') gallery.broken = (gallery.broken + 1) % 4
    if (op === 'still') gallery.paused = !gallery.paused
    if (op === 'sideways') gallery.sideways()
    if (op === 'turnaround') gallery.turnaround()
    if (op === 'advance' && gallery.paused) gallery.frameStep = true
    if (op === 'pace') {
      gallery.rate = gallery.rate === 1 ? 0.5 : gallery.rate === 0.5 ? 0.25 : 1
      gallery.paused = false
    }
    if (op === 'pose') {
      const list =
        gallery.target === 'sword'
          ? ['idle', 'walk', 'run', 'shatter', 'heavy', 'dodge', 'counter', 'ult']
          : ['idle', 'run', 'pounce', 'wave', 'crush', 'stagger']
      gallery.pose = list[(list.indexOf(gallery.pose) + 1) % list.length]
      gallery.paused = false
      gallery.age = 0
    }
    galleryLabels()
    return
  }
  if (['story', 'normal', 'master'].includes(op)) {
    const s = fresh(op as Difficulty)
    if (page === 'duel') {
      const record = lib.get('duel')
      if (record) s.flags = { ...record.flags }
    }
    if (page === 'start' && lib.get('main')) lib.write('previous', lib.get('main'))
    void start(s, page === 'duel', page === 'start')
  } else if (op === 'restore') {
    const p = lib.get('previous')!
    if (lib.get('main')) lib.write('previous', lib.get('main'))
    lib.write('main', p)
    void start(p)
  } else if (op === 'continue') void start(lib.get('main')!)
  else if (op === 'again') void start({ ...fresh(g.saved.mode), flags: { ...g.f } }, true)
  else if (op === 'epilogue') void start(lib.get('ending')!)
  else if (op === 'full') {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    else void document.documentElement.requestFullscreen?.().catch(() => {})
  } else if (op === 'resetKeys') {
    opts.keys = { ...defaults }
    lib.write('settings', opts)
    apply()
    menu('keys')
  } else if (op === 'home') home()
  else if (op === 'back') back()
  else if (op === 'resume') resume()
  else if (op === 'retry' || op === 'easier') restart(op === 'easier')
  else menu(op)
})
document.addEventListener('input', (e) => {
  const item = e.target as HTMLInputElement
  const k = item.dataset.opt
  if (page === 'scene' && item === scrub) {
    w.moment.time = Number(item.value) / 1000
    rolling = false
    label('roll', '慢放')
    return
  }
  if (k) {
    if (k === 'autoLock' && !item.checked && g) g.focus = undefined
    ;(opts as any)[k] =
      item.type === 'checkbox' ? item.checked : item.type === 'range' ? Number(item.value) : item.value
    apply()
    lib.write('settings', opts)
  }
})
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return
  if (bind) {
    e.preventDefault()
    if (e.code !== 'Escape' && /^(Key[A-Z]|Digit[0-9]|Space|ShiftLeft|ShiftRight)$/.test(e.code)) {
      const old = (Object.keys(defaults) as Key[]).find((k) => opts.keys[k] === e.code)
      if (old) opts.keys[old] = opts.keys[bind]
      opts.keys[bind] = e.code
      apply()
      lib.write('settings', opts)
    }
    menu('keys')
    return
  }
  if (!playing) {
    if (page === 'gallery' && e.code === 'Period') {
      e.preventDefault()
      gallery.paused = gallery.frameStep = true
      galleryLabels()
      return
    }
    if ((page === 'scene' || page === 'gallery') && e.code === 'KeyH') {
      el('gallery').classList.toggle('clean')
      return
    }
    if (
      (page === 'scene' || page === 'gallery') &&
      e.code === 'Escape' &&
      el('gallery').classList.contains('clean')
    ) {
      el('gallery').classList.remove('clean')
      return
    }
    if (e.code === 'Escape' && page !== 'title' && page !== 'loading') back()
    if (e.code === 'KeyM' && page === 'journal' && active) {
      e.preventDefault()
      resume()
    }
    if (e.code === 'Tab' && page === 'manual' && active) {
      e.preventDefault()
      resume()
    }
    if (e.code === 'Enter' && page === 'death') {
      e.preventDefault()
      restart()
    }
    return
  }
  if (g.dead || g.complete) return
  if (w.moment.active && (e.code === opts.keys.use || e.code === 'Enter')) {
    w.moment.stop()
    return
  }
  if (e.code === 'Escape' || (e.code === 'KeyP' && !Object.values(opts.keys).includes('KeyP'))) {
    e.preventDefault()
    menu('pause')
    return
  }
  if (w.moment.active) {
    e.preventDefault()
    return
  }
  if (e.code === 'Tab') {
    e.preventDefault()
    menu('manual')
    return
  }
  if (e.code === 'KeyM' && !Object.values(opts.keys).includes('KeyM')) {
    menu('journal')
    return
  }
  if (e.code === 'Enter' || e.code === opts.keys.use) g.reverseCrank = isRunHeld()
  if (e.code === 'Enter' && (g.interact || g.scene)) {
    g.input('use')
    return
  }
  if (e.code === 'KeyZ' && !Object.values(opts.keys).includes(e.code)) {
    g.camYaw = g.focus ? face(g.pos, g.focus.pos) : face(g.pos, hud.compass.next(g))
    w.pitch = 0.24
    w.orbit = 0
    return
  }
  const k = (Object.keys(defaults) as Key[]).find((k) => opts.keys[k] === e.code)
  if (!k && !e.code.startsWith('Arrow')) return
  e.preventDefault()
  pressed.add(e.code)
  if (k && !['up', 'down', 'leftward', 'rightward', 'run'].includes(k)) g.input(k as Input)
})
window.addEventListener('keyup', (e) => {
  pressed.delete(e.code)
  if (playing && !w.moment.active && e.code === opts.keys.right) g.input('release')
})
stage.addEventListener('mousedown', (e) => {
  if (!playing || g.dead || g.complete || w.moment.active) return
  e.preventDefault()
  if (!capture) pointer()
  if (e.button === 0) g.input('left')
  if (e.button === 1) g.input('lock')
  if (e.button === 2) g.input('right')
})
window.addEventListener('mouseup', (e) => {
  if (playing && !w.moment.active && e.button === 2) g.input('release')
})
document.addEventListener('contextmenu', (e) => {
  if (playing || page === 'gallery' || page === 'scene') e.preventDefault()
})
stage.addEventListener(
  'wheel',
  (e) => {
    if (playing) w.radius = clamp(w.radius + Math.sign(e.deltaY) * 0.44, 3.2, 8.1)
    if (page === 'gallery')
      gallery.dist = clamp(gallery.dist * Math.exp(Math.sign(e.deltaY) * 0.12), 0.45, 18)
    if (page === 'scene')
      w.moment.zoom = clamp(w.moment.zoom * Math.exp(Math.sign(e.deltaY) * 0.072), 0.52, 2.3)
  },
  { passive: true }
)
window.addEventListener('mousemove', (e) => {
  if (page === 'scene' && e.buttons === 1 && e.target === stage) {
    const m = w.moment
    m.orbit -= e.movementX * 0.008
    m.lift = clamp(m.lift + e.movementY * 0.012, -1, 5)
    return
  }
  if (page === 'gallery') {
    if (e.buttons === 1) {
      gallery.auto = false
      galleryLabels()
      gallery.turn += e.movementX * 0.009
      gallery.lift = clamp(gallery.lift + e.movementY * 0.006, -0.11, 1.13)
    }
    if (e.buttons === 2) gallery.focus = clamp(gallery.focus + e.movementY * 0.002 * gallery.dist, 0, 5)
    return
  }
  if (!playing || g.dead || g.complete || Math.abs(e.movementX) > 350 || Math.abs(e.movementY) > 300) return
  const k = opts.sens * 0.000024
  if (g.scene || w.moment.active) return
  if (!g.focus) g.camYaw -= e.movementX * k
  else if (g.focus.kind === 'boss') w.orbit = clamp(w.orbit - e.movementX * k * 0.6, -0.73, 0.39)
  w.pitch = clamp(w.pitch + e.movementY * k * (opts.reverse ? -1 : 1), -0.14, 0.84)
})
function lose() {
  if (playing && !g.dead && !g.complete) menu('pause')
}
window.addEventListener('blur', lose)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    lose()
    void sound.ctx?.suspend()
  } else if (playing || page === 'gallery' || page === 'scene') void sound.ctx?.resume()
})
window.addEventListener('resize', () => {
  if (w) {
    w.resize()
    if (g && !playing && active) {
      w.draw(g, 0)
      hud.draw(g, w, 0)
    }
  }
})
function isRunHeld() {
  const a = opts.keys
  return (
    pressed.has(a.run) ||
    (a.run === 'ShiftLeft' && !Object.values(a).includes('ShiftRight') && pressed.has('ShiftRight'))
  )
}
function simulate(dt: number) {
  if (w.moment.active) return
  const k = (s: string) => Number(pressed.has(s)),
    a = opts.keys
  if (g.scene) {
    g.tick(dt)
    return
  }
  if (!g.focus) g.camYaw += (k('ArrowLeft') - k('ArrowRight')) * dt * 2.62
  else if (g.focus.kind === 'boss')
    w.orbit = clamp(w.orbit + (k('ArrowLeft') - k('ArrowRight')) * dt, -0.73, 0.39)
  w.pitch = clamp(w.pitch + (k('ArrowDown') - k('ArrowUp')) * dt * 1.55, -0.14, 0.84)
  const x = k(a.rightward) - k(a.leftward),
    z = k(a.down) - k(a.up),
    c = Math.cos(g.camYaw),
    s = Math.sin(g.camYaw)
  const running = isRunHeld()
  g.haste = running !== (opts.alwaysRun && !g.fighting)
  g.pushControl = -z
  g.move.set(c * x + s * z, 0, c * z - s * x).normalize()
  g.tick(dt)
}
let driving = false
function frame(t: number) {
  if (TEST_BUILD && driving) {
    requestAnimationFrame(frame)
    return
  }
  if (page === 'gallery' || page === 'scene') sound.gallery()
  if (page === 'gallery') {
    gallery.draw(clamp(t / 1000 - last, 0, 0.065))
    last = t / 1000
  }
  if (page === 'scene') {
    drawTake(clamp(t / 1000 - last, 0, 0.065))
    last = t / 1000
  }
  if (playing && loaded) {
    const delta = Math.max(0.0001, t / 1000 - last),
      dt = Math.min(0.095, delta)
    last = t / 1000
    acc += dt
    while (acc >= 1 / 60) {
      w.between.capture(g)
      simulate(1 / 60)
      acc -= 1 / 60
    }
    w.draw(g, dt, acc * 60)
    hud.draw(g, w, dt)
    w.measure(delta)
    el('game').style.opacity = w.moment.active ? '0' : '1'
    sound.update(
      g.fighting,
      g.boss?.kind === 'boss',
      g.s === 7 ? 'escort' : g.restored,
      g.pendingTravel ? g.cartSpeed : g.speed,
      g.scene?.id === 'home' || g.scene?.id === 'release' || g.boss?.state === 'bow',
      g.zone === '听风廊' || (g.d >= 170 && g.d <= 184),
      w.hero.stepCount,
      g.boss?.phase
    )
    if (stopAt && now() >= stopAt) {
      stopAt = 0
      menu(g.dead ? 'death' : 'complete')
    }
  }
  requestAnimationFrame(frame)
}
if (TEST_BUILD) {
  Object.assign(window, {
    probe: () => ({
      g,
      w,
      gallery,
      lib,
      hud,
      pressed,
      page,
      playing,
      opts,
      sound,
      gameFrom,
      simulate,
      start,
      menu,
      resume,
      drive: (v: boolean) => {
        last = now()
        driving = v
      },
    }),
  })
}
async function boot() {
  // 离线包在主菜单期间解压，网页包复用头部预加载的模型请求。
  void loadHero().catch(() => {})
  await lib.open()
  const stored = lib.get<typeof fallback>('settings')
  if (stored) {
    for (const key of Object.keys(fallback) as (keyof typeof fallback)[]) {
      if (typeof fallback[key] === 'boolean' && typeof stored[key] === 'boolean')
        Object.assign(opts, { [key]: stored[key] })
    }
    for (const n of ['master', 'music', 'sens', 'echo'] as const)
      if (Number.isFinite(stored[n]))
        opts[n] = clamp(stored[n], n === 'sens' ? 20 : 0, n === 'sens' ? 210 : 100)
    if (['auto', 'high', 'low'].includes(stored.quality)) opts.quality = stored.quality
    const keys = { ...defaults }
    for (const k of Object.keys(defaults) as Key[]) {
      const v = stored.keys?.[k]
      if (v && /^(Key[A-Z]|Digit[0-9]|Space|ShiftLeft|ShiftRight)$/.test(v)) keys[k] = v
    }
    if (new Set(Object.values(keys)).size === Object.values(keys).length) opts.keys = keys
  }
  apply()
  home()
  requestAnimationFrame(frame)
}
boot().catch(error)
