import React, { useEffect, useRef, useState } from 'react'
import { createBattle, mulberry32, resizeBattle, stepBattle } from '../../utils/composerBattle'
import type { BattleState } from '../../utils/composerBattle'

/**
 * A pixel skirmish drawn over the AI composer while an answer streams: the
 * panel's "working" signal. Decoration only: `pointer-events-none` and
 * `aria-hidden`, so typing, Send/Stop and the tests never notice it. It never
 * starts under `prefers-reduced-motion`, and the loop runs only while shown.
 *
 * The simulation is utils/composerBattle.ts; this file only paints it.
 */

const FADE_MS = 400
/** CSS pixels per sprite pixel. */
const PX = 2
/** The simulation's heights and the small props were tuned at 2; scale them with the sprites. */
const K = PX / 2
/** Ground line, in CSS pixels above the canvas bottom. */
const GROUND = 5

// Sprites face right; team 1 is mirrored. One character per sprite pixel:
// t team colour, s skin, d dark, l light, e eye, a antenna, . empty.
const SOLDIER_A = ['.ttt..', '.tss..', 'tttlll', '.tt...', '.tt...', '.d.d..']
const SOLDIER_B = ['.ttt..', '.tss..', 'tttlll', '.tt...', '.tt...', '..dd..']
const SOLDIER_DOWN = ['.s.t..', 'ttttdd']
const ROBOT_A = ['...a...', '...d...', '.lllll.', '.lelel.', '.lllll.', 'ddllldd', '.lllll.', '.d...d.']
const ROBOT_B = [...ROBOT_A.slice(0, 7), '..d.d..']

interface Palette {
  teams: [string, string]
  skin: string
  dark: string
  light: string
  eye: string
  cover: string
}

function readPalette(el: Element): Palette {
  const css = getComputedStyle(el)
  const v = (name: string, fallback: string): string => css.getPropertyValue(name).trim() || fallback
  return {
    teams: [v('--color-accent', '#7440d5'), v('--color-warning-text', '#b95a00')],
    skin: v('--color-fg-secondary', '#888'),
    dark: v('--color-fg-tertiary', '#666'),
    light: v('--color-fg', '#ddd'),
    eye: v('--color-success-text', '#3a6'),
    cover: v('--color-fg-faint', '#555')
  }
}

function sprite(
  ctx: CanvasRenderingContext2D,
  rows: string[],
  centreX: number,
  bottomY: number,
  flip: boolean,
  colour: (ch: string) => string
): void {
  const width = rows[0].length
  const left = Math.round(centreX - (width * PX) / 2)
  const top = Math.round(bottomY - rows.length * PX)
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < width; c++) {
      const ch = rows[r][flip ? width - 1 - c : c]
      if (ch === '.') continue
      ctx.fillStyle = colour(ch)
      ctx.fillRect(left + c * PX, top + r * PX, PX, PX)
    }
  }
}

function paint(ctx: CanvasRenderingContext2D, s: BattleState, h: number, p: Palette): void {
  const ground = h - GROUND
  ctx.clearRect(0, 0, s.w, h)

  // A sandbag in front of each squad.
  ctx.fillStyle = p.cover
  for (const x of [s.w * 0.4, s.w * 0.6]) {
    ctx.fillRect(Math.round(x - 5 * K), ground - 4 * K, 10 * K, 4 * K)
    ctx.fillRect(Math.round(x - 3 * K), ground - 6 * K, 6 * K, 2 * K)
  }

  for (const o of s.soldiers) {
    const team = p.teams[o.team]
    const colour = (ch: string): string => (ch === 't' ? team : ch === 's' ? p.skin : ch === 'l' ? p.light : p.dark)
    const flip = o.team === 1
    if (o.state === 'down') {
      ctx.globalAlpha = Math.min(1, o.downFor / 0.6)
      sprite(ctx, SOLDIER_DOWN, o.x, ground, flip, colour)
      ctx.globalAlpha = 1
      continue
    }
    const walking = o.state === 'enter' && Math.floor(o.step * 6) % 2 === 1
    sprite(ctx, walking ? SOLDIER_B : SOLDIER_A, o.x, ground, flip, colour)
    if (o.flash > 0) {
      ctx.fillStyle = p.light
      ctx.fillRect(Math.round(o.x + (flip ? -5 : 3) * PX), ground - 4.5 * PX, 2 * PX, 2 * PX)
    }
  }

  const r = s.robot
  const lit = r.blink > 0 || Math.floor(r.step * 2) % 2 === 0
  sprite(ctx, r.pause <= 0 && Math.floor(r.step * 5) % 2 === 1 ? ROBOT_B : ROBOT_A, r.x, ground, r.goal < r.x, (ch) =>
    ch === 'l' ? p.skin : ch === 'e' ? p.eye : ch === 'a' ? (lit ? p.eye : p.dark) : p.dark
  )

  for (const shot of s.shots) {
    ctx.fillStyle = p.teams[shot.team]
    ctx.fillRect(Math.round(shot.x - 1.5 * PX), Math.round(ground - shot.y * K), 3 * PX, PX)
  }

  ctx.fillStyle = p.light
  for (const k of s.sparks) {
    ctx.globalAlpha = Math.min(1, k.life / 0.2)
    ctx.fillRect(Math.round(k.x), Math.round(ground - k.y * K), PX, PX)
  }
  ctx.globalAlpha = 1
}

export function ComposerBattle({ active, dimmed }: { active: boolean; dimmed: boolean }): React.ReactElement {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  // Outlives `active` by the fade, so the scene fades out instead of vanishing.
  const [running, setRunning] = useState(false)

  useEffect(() => {
    if (active) {
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) setRunning(true)
      return
    }
    const timer = setTimeout(() => setRunning(false), FADE_MS + 50)
    return () => clearTimeout(timer)
  }, [active])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!running || !canvas || !ctx) return

    const rng = mulberry32(Date.now())
    let state: BattleState | null = null
    let height = 0
    let palette = readPalette(canvas)
    let frame = 0
    let last = performance.now()
    let raf = 0

    const fit = (): void => {
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      if (w <= 0 || h <= 0) return
      const dpr = window.devicePixelRatio || 1
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      height = h
      if (state) resizeBattle(state, w)
      else state = createBattle(w, rng)
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(canvas)

    const tick = (now: number): void => {
      raf = requestAnimationFrame(tick)
      const dt = (now - last) / 1000
      last = now
      if (!state) return
      // Follow a theme switch mid-answer without reading styles every frame.
      if (++frame % 60 === 0) palette = readPalette(canvas)
      stepBattle(state, dt, rng)
      paint(ctx, state, height, palette)
    }
    raf = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
    }
  }, [running])

  const opacity = active && running ? (dimmed ? 0.3 : 0.9) : 0
  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="ai-composer-battle"
      data-running={running ? 'true' : 'false'}
      className="pointer-events-none absolute inset-px rounded-[inherit] transition-opacity ease-out"
      style={{ opacity, transitionDuration: `${FADE_MS}ms`, width: 'calc(100% - 2px)', height: 'calc(100% - 2px)' }}
    />
  )
}
