import { describe, expect, it } from 'vitest'
import { createBattle, mulberry32, resizeBattle, squadSize, stepBattle } from '../../src/renderer/src/utils/composerBattle'

const run = (seed: number, w: number, seconds: number) => {
  const rng = mulberry32(seed)
  const s = createBattle(w, rng)
  const seen = { shots: 0, downs: 0, sparks: 0 }
  for (let t = 0; t < seconds; t += 1 / 60) {
    stepBattle(s, 1 / 60, rng)
    seen.shots = Math.max(seen.shots, s.shots.length)
    seen.downs = Math.max(seen.downs, s.soldiers.filter((o) => o.state === 'down').length)
    seen.sparks = Math.max(seen.sparks, s.sparks.length)
  }
  return { s, seen }
}

describe('composer battle', () => {
  it('sizes the squads to the text box', () => {
    expect(squadSize(100)).toBe(2)
    expect(squadSize(320)).toBe(4)
    expect(squadSize(2000)).toBe(5)
  })

  it('is deterministic for a seed', () => {
    const a = run(7, 320, 20).s
    const b = run(7, 320, 20).s
    expect(a.soldiers.map((o) => [o.x, o.state])).toEqual(b.soldiers.map((o) => [o.x, o.state]))
    expect(a.robot.x).toBe(b.robot.x)
  })

  it('fights for a long answer without leaking or leaving the box', () => {
    for (const seed of [1, 2, 3]) {
      const { s, seen } = run(seed, 320, 180)
      // Something actually happens.
      expect(seen.shots).toBeGreaterThan(0)
      expect(seen.downs).toBeGreaterThan(0)
      // Nothing piles up, however long the answer takes.
      expect(seen.shots).toBeLessThan(40)
      expect(seen.sparks).toBeLessThan(80)
      expect(s.soldiers).toHaveLength(8)
      for (const o of s.soldiers) {
        expect(Number.isFinite(o.x)).toBe(true)
        expect(o.x).toBeGreaterThan(-80)
        expect(o.x).toBeLessThan(400)
        // Each side stays on its own half.
        if (o.state === 'hold') expect(o.team === 0 ? o.x < 160 : o.x > 160).toBe(true)
      }
      expect(s.robot.x).toBeGreaterThan(320 * 0.25)
      expect(s.robot.x).toBeLessThan(320 * 0.75)
    }
  })

  it('ignores a stalled frame instead of teleporting', () => {
    const rng = mulberry32(4)
    const s = createBattle(320, rng)
    const before = s.soldiers[0].x
    stepBattle(s, 30, rng)
    expect(Math.abs(s.soldiers[0].x - before)).toBeLessThan(5)
  })

  it('keeps the scene when the box is resized', () => {
    const { s } = run(5, 320, 10)
    const homes = s.soldiers.map((o) => o.home / s.w)
    resizeBattle(s, 480)
    expect(s.w).toBe(480)
    s.soldiers.forEach((o, i) => expect(o.home / 480).toBeCloseTo(homes[i]))
    resizeBattle(s, 0)
    expect(s.w).toBe(480)
  })
})
