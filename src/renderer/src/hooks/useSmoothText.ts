import { useEffect, useRef, useState } from 'react'
import { nextShownLength } from '../utils/smoothText'
import { prefersReducedMotion } from '../utils/reducedMotion'

/** About 30 times a second: smooth to read, and half the work or less of every frame. */
const STEP_MS = 32

/** Text that arrives in bursts, revealed at an even pace. What's there at first shows at once. */
export function useSmoothText(text: string): string {
  const [shown, setShown] = useState(text.length)
  const latest = useRef({ text, shown })
  const frame = useRef(0)

  useEffect(() => {
    latest.current.text = text
    if (frame.current || latest.current.shown >= text.length) return
    if (prefersReducedMotion()) {
      latest.current.shown = text.length
      setShown(text.length)
      return
    }
    let last = performance.now()
    const tick = (now: number): void => {
      const state = latest.current
      if (now - last >= STEP_MS) {
        state.shown = nextShownLength(state.text, state.shown, now - last)
        last = now
        setShown(state.shown)
      }
      // Runs only while there's something left to show.
      frame.current = state.shown < state.text.length ? requestAnimationFrame(tick) : 0
    }
    frame.current = requestAnimationFrame(tick)
  }, [text])

  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current)
      frame.current = 0
    },
    []
  )

  return shown >= text.length ? text : text.slice(0, shown)
}
