/**
 * The simulation behind the AI composer's "answer is streaming" animation:
 * two small squads trade shots across the text box while a robot strolls
 * between them and swats some of the shots away.
 *
 * Pure and React-free so vitest can run it. All randomness comes from the
 * `Rng` passed in. Units are CSS pixels and seconds; `y` is height above the
 * ground line, so the renderer decides where the ground sits.
 */

export type Rng = () => number

/** Small seeded PRNG (mulberry32): deterministic runs for tests. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export type Team = 0 | 1

export interface Soldier {
  team: Team
  x: number
  /** Where this soldier stands and fires from. */
  home: number
  state: 'enter' | 'hold' | 'down'
  /** Seconds until the next shot (while holding). */
  cooldown: number
  /** Seconds of muzzle flash left. */
  flash: number
  /** Seconds left lying down before a replacement walks in. */
  downFor: number
  /** Walk-cycle clock. */
  step: number
}

export interface Shot {
  team: Team
  x: number
  y: number
  vx: number
  target: Soldier
  /** Where the target stood when the shot was fired. */
  targetX: number
  /** Decided at fire time: does it land if the target is still there? */
  hits: boolean
  /** The robot gets one chance to deflect each shot. */
  passedRobot: boolean
}

export interface Spark {
  x: number
  y: number
  vx: number
  vy: number
  life: number
}

export interface Robot {
  x: number
  goal: number
  pause: number
  step: number
  /** Seconds its antenna stays lit after a deflection. */
  blink: number
}

export interface BattleState {
  w: number
  soldiers: Soldier[]
  shots: Shot[]
  sparks: Spark[]
  robot: Robot
}

const WALK_SPEED = 30
const ROBOT_SPEED = 16
const SHOT_SPEED = 230
const HIT_CHANCE = 0.3
const DEFLECT_CHANCE = 0.45
const DOWN_SECONDS = 2.2
const MAX_STEP = 0.05
/** How far past an edge things spawn and die. */
const MARGIN = 12

export function squadSize(w: number): number {
  return Math.max(2, Math.min(5, Math.floor(w / 80)))
}

export function createBattle(w: number, rng: Rng): BattleState {
  const n = squadSize(w)
  const soldiers: Soldier[] = []
  for (const team of [0, 1] as const) {
    for (let i = 0; i < n; i++) {
      const fromEdge = w * (0.05 + (0.3 * (i + 0.5)) / n)
      // Start a few steps short of the firing line, so the fight is on within
      // a second however wide the box is. Only replacements walk in from the edge.
      const back = 16 + rng() * 20
      soldiers.push({
        team,
        x: team === 0 ? fromEdge - back : w - fromEdge + back,
        home: team === 0 ? fromEdge : w - fromEdge,
        state: 'enter',
        cooldown: 0,
        flash: 0,
        downFor: 0,
        step: rng()
      })
    }
  }
  return {
    w,
    soldiers,
    shots: [],
    sparks: [],
    robot: { x: w / 2, goal: w * (0.35 + rng() * 0.3), pause: 0.6, step: 0, blink: 0 }
  }
}

/** Keeps the scene when the text box changes width. */
export function resizeBattle(s: BattleState, w: number): void {
  if (w <= 0 || s.w <= 0 || w === s.w) return
  const k = w / s.w
  for (const o of s.soldiers) {
    o.x *= k
    o.home *= k
  }
  for (const o of s.shots) {
    o.x *= k
    o.targetX *= k
  }
  for (const o of s.sparks) o.x *= k
  s.robot.x *= k
  s.robot.goal *= k
  s.w = w
}

const crossed = (from: number, to: number, at: number): boolean => (from - at) * (to - at) <= 0

function burst(s: BattleState, x: number, y: number, count: number, rng: Rng): void {
  for (let i = 0; i < count; i++) {
    s.sparks.push({ x, y, vx: (rng() - 0.5) * 70, vy: 20 + rng() * 50, life: 0.25 + rng() * 0.2 })
  }
}

export function stepBattle(s: BattleState, elapsed: number, rng: Rng): void {
  const dt = Math.max(0, Math.min(elapsed, MAX_STEP))
  if (dt === 0) return

  for (const o of s.soldiers) {
    o.flash = Math.max(0, o.flash - dt)
    if (o.state === 'enter') {
      const dir = Math.sign(o.home - o.x)
      // Faster in a wide box, so a replacement is never minutes away.
      o.x += dir * Math.max(WALK_SPEED, s.w * 0.09) * dt
      o.step += dt
      if (dir === 0 || Math.sign(o.home - o.x) !== dir) {
        o.x = o.home
        o.state = 'hold'
        o.cooldown = 0.3 + rng() * 1.2
      }
    } else if (o.state === 'hold') {
      o.cooldown -= dt
      if (o.cooldown <= 0) {
        const enemies = s.soldiers.filter((e) => e.team !== o.team && e.state === 'hold')
        o.cooldown = 0.7 + rng() * 1.6
        if (enemies.length > 0) {
          const target = enemies[Math.floor(rng() * enemies.length)]
          o.flash = 0.08
          s.shots.push({
            team: o.team,
            x: o.x + (o.team === 0 ? 7 : -7),
            y: 6 + rng() * 3,
            vx: o.team === 0 ? SHOT_SPEED : -SHOT_SPEED,
            target,
            targetX: target.x,
            hits: rng() < HIT_CHANCE,
            passedRobot: false
          })
        }
      }
    } else {
      o.downFor -= dt
      if (o.downFor <= 0) {
        o.x = o.team === 0 ? -MARGIN : s.w + MARGIN
        o.state = 'enter'
      }
    }
  }

  const r = s.robot
  r.blink = Math.max(0, r.blink - dt)
  if (r.pause > 0) {
    r.pause -= dt
  } else {
    const dir = Math.sign(r.goal - r.x)
    r.x += dir * ROBOT_SPEED * dt
    r.step += dt
    if (dir === 0 || Math.sign(r.goal - r.x) !== dir) {
      r.x = r.goal
      r.pause = 0.5 + rng() * 2
      r.goal = s.w * (0.3 + rng() * 0.4)
    }
  }

  s.shots = s.shots.filter((shot) => {
    const from = shot.x
    shot.x += shot.vx * dt
    if (!shot.passedRobot && crossed(from, shot.x, r.x)) {
      shot.passedRobot = true
      if (rng() < DEFLECT_CHANCE) {
        r.blink = 0.3
        burst(s, r.x, shot.y, 3, rng)
        return false
      }
    }
    if (shot.hits && crossed(from, shot.x, shot.targetX)) {
      const t = shot.target
      if (t.state === 'hold' && Math.abs(t.x - shot.targetX) < 6) {
        t.state = 'down'
        t.downFor = DOWN_SECONDS
        burst(s, t.x, shot.y, 2, rng)
        return false
      }
    }
    return shot.x > -MARGIN && shot.x < s.w + MARGIN
  })

  s.sparks = s.sparks.filter((p) => {
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.vy -= 260 * dt
    p.life -= dt
    return p.life > 0 && p.y > 0
  })
}
