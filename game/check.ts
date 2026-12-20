import { strict as assert } from 'node:assert'
import { Journey } from './journey'
import { fresh, type Difficulty } from './core'
import { route } from './route'
for (const mode of ['normal', 'story', 'master'] as Difficulty[]) {
  for (const alt of [true, false])
    for (let mask = 0; mask < 8; mask++) {
      const events: Record<string, number> = {}
      const g = new Journey(fresh(mode), (e) => {
        events[e.what] = (events[e.what] || 0) + 1
      })
      try {
        for (const state of route(g, mask, alt, mode === 'normal')) void state
        assert(g.complete)
        assert.equal(g.s, 8)
        assert.equal(g.score, mask.toString(2).replaceAll('0', '').length)
        assert.equal(g.capacity, mask & 1 ? 3 : 2)
        assert(events.save >= 18)
        assert.equal(events.complete, 1)
        console.log(
          mode,
          mask,
          alt ? 'west' : 'east',
          g.score,
          Math.round(g.time),
          events.contact,
          events.cut,
          'OK'
        )
      } catch (e) {
        console.error('FAILED', mode, mask, alt, g.zone, g.pos, g.battle, g.s, (e as Error).message)
        process.exitCode = 1
      }
    }
}
