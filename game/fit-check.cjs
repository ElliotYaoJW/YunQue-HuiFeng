// 对比空手、持剑与走跑时的细节。临时机位仍用游戏后期与材质。
const { chromium } = require('playwright')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true })
  const dir = '../fitting/'
  fs.mkdirSync(dir, { recursive: true })
  try {
    const p = await b.newPage({ viewport: { width: 968, height: 880 } })
    p.on('pageerror', (e) => console.log('ERR', e.message))
    await p.goto(pathToFileURL('../trial.html').href)
    await p.locator('[data-do=gallery]').click()
    await p.waitForFunction(() => window.probe()?.page === 'gallery')
    await p.evaluate(() => {
      const { drive, w, gallery: a } = probe()
      drive(true)
      w.setQuality('high')
      a.sideways()
      a.draw(1 / 60)
    })
    for (const [name, speed, hand, seq] of [
      ['walk', 1.62, true, [0, 8, 16, 24, 32, 40, 48]],
      ['dash', 5.28, true, [0, 9, 18, 27]],
      ['rest', 0, true, [0]],
      ['ready', 0, false, [0]],
    ]) {
      const res = await p.evaluate(
        ({ speed, hand, seq }) => {
          const { gallery: a, w } = probe()
          const poses = [],
            h = a.hero
          let skin
          h.root.traverse((o) => {
            if (o.material?.name === 'Skin') skin = o
          })
          const location = (n) => h.root.getObjectByName(n).getWorldPosition(a.cam.position.clone())
          const dt = 1 / 60
          const photo = (kind, center, dist, yaw, pitch) => {
            const c = a.cam
            c.position
              .set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))
              .multiplyScalar(dist)
              .add(center)
            c.lookAt(center)
            c.updateProjectionMatrix()
            w.film.render(a.scene, c, dist + 0.25, 0, 0, true, 0.35)
            poses.push([kind, w.gl.domElement.toDataURL('image/jpeg', 0.964).split(',')[1]])
          }
          for (let i = -67; i <= seq.at(-1); i++) {
            a.t += dt
            h.update({
              calm: true,
              sheathed: hand,
              snapSheath: true,
              time: a.t,
              dt,
              speed,
              moveX: 0,
              moveZ: -1,
              action: speed ? 'run' : 'idle',
              t: 0,
              bell: true,
              tassel: true,
              power: 3,
            })
            if (!seq.includes(i)) continue
            h.root.updateMatrixWorld(true)
            a.soles(h.feet, true)
            let boot = location('FootR')
            const glove = location('HandR')
            if (hand) {
              const point = glove
                .clone()
                .addScaledVector(glove.clone().sub(location('ForeR')).normalize(), 0.073)
              photo('hand' + i, point, 0.56, 1.11, -0.05)
              if (!i) photo('low' + i, point, 0.57, 2.27, -0.43)
            } else photo('grip' + i, location('Jian'), 0.61, 1.51, 0.06)
            if (!i || speed === 1.62)
              photo('boot' + i, boot.add({ x: 0, y: 0.01, z: -0.028 }), 0.86, 1.203, 0.17)
            if (!i) photo('body', a.cam.position.clone().set(0, 0.955, 0), 3.54, 1.57, 0.04)
            if (i % 16 === 0) {
              photo('front' + i, a.cam.position.clone().set(0, 0.966, 0), 3.52, 0.04, 0.045)
              photo('back' + i, a.cam.position.clone().set(0, 0.966, 0), 3.52, 3.14, 0.045)
            }
          }
          return {
            poses,
            keys: skin.morphTargetDictionary,
            value: skin.morphTargetInfluences,
            err: w.gl.getContext().getError(),
          }
        },
        { speed, hand, seq }
      )
      console.log(name, res.keys, res.value, res.err)
      for (const [view, bytes] of res.poses)
        fs.writeFileSync(dir + name + '-' + view + '.jpg', Buffer.from(bytes, 'base64'))
    }
  } finally {
    await b.close()
  }
})()
