import { useEffect, useRef, useState } from 'react'
import { prefersReducedMotion } from '../utils/reducedMotion'

const NEAR_BOTTOM_PX = 120
/** Time to cover most of the way to the new bottom. */
const GLIDE_MS = 90
/** At most about 60 steps a second: on a 120Hz screen twice as many cost twice the painting and look the same. */
const MIN_STEP_MS = 12
/** A scroll this soon after the wheel or a key is the user's. */
const USER_SCROLL_MS = 1000
const SCROLL_UP_KEYS = new Set(['ArrowUp', 'PageUp', 'Home', ' '])

interface StickToBottom {
  scrollRef: React.RefObject<HTMLDivElement>
  /** For the element inside that grows. */
  contentRef: (el: HTMLElement | null) => void
}

/**
 * Follow new content by gliding down to it, but don't fight a user who
 * scrolled up. Growth is heard from a ResizeObserver, so nothing has to say
 * when it happens and nothing runs while the content stands still.
 */
export function useStickToBottom(): StickToBottom {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [content, setContent] = useState<HTMLElement | null>(null)

  useEffect(() => {
    const el = scrollRef.current
    if (!el || !content) return
    let isPinned = true
    let frame = 0
    let { clientWidth: width, clientHeight: height } = el
    let top = el.scrollTop
    let bottom = 0
    let lastInput = -Infinity
    let isDragging = false

    const stopGlide = (): void => {
      cancelAnimationFrame(frame)
      frame = 0
    }
    const jump = (): void => {
      stopGlide()
      el.scrollTop = bottom
      top = el.scrollTop
    }
    const glide = (): void => {
      let last = performance.now()
      const tick = (now: number): void => {
        if (now - last < MIN_STEP_MS) {
          frame = requestAnimationFrame(tick)
          return
        }
        const left = bottom - top
        // Whole pixels: some screens round smaller steps away.
        const step = Math.max(1, Math.round(left * (1 - Math.exp(-(now - last) / GLIDE_MS))))
        last = now
        if (left <= step) return jump()
        top += step
        el.scrollTop = top
        frame = requestAnimationFrame(tick)
      }
      frame = requestAnimationFrame(tick)
    }

    const onInput = (): void => {
      lastInput = performance.now()
    }
    const onKey = (e: KeyboardEvent): void => {
      if (SCROLL_UP_KEYS.has(e.key)) onInput()
    }
    // The scrollbar, or a selection dragged past the edge. Not a click: answering
    // a card closes it, and the shorter content scrolls by itself.
    const onPointer = (e: PointerEvent): void => {
      if (e.type === 'pointermove' && !isDragging) return
      isDragging = e.type !== 'pointerup' && e.buttons !== 0
    }

    const onScroll = (): void => {
      // A resize scrolls too, before the observer below hears of it.
      if (el.clientWidth !== width || el.clientHeight !== height) return
      const now = el.scrollTop
      const isNear = el.scrollHeight - now - el.clientHeight < NEAR_BOTTOM_PX
      // The browser scrolls up too, when content gets shorter; only the user means it.
      const isUser = isDragging || performance.now() - lastInput < USER_SCROLL_MS
      if (isUser && now < top - 1) isPinned = isNear
      else if (isNear) isPinned = true
      if (!isPinned) stopGlide()
      top = now
    }

    const observer = new ResizeObserver(() => {
      const isResized = el.clientWidth !== width || el.clientHeight !== height
      width = el.clientWidth
      height = el.clientHeight
      bottom = el.scrollHeight - height
      if (!isPinned) return
      // The panel itself changed, or there's a whole conversation to pass: be there at once.
      if (isResized || bottom - top > height || bottom <= top || prefersReducedMotion()) jump()
      else if (!frame) glide()
    })
    const listeners = new AbortController()
    const passive = { passive: true, signal: listeners.signal }
    el.addEventListener('scroll', onScroll, passive)
    el.addEventListener('wheel', onInput, passive)
    el.addEventListener('keydown', onKey, passive)
    el.addEventListener('pointerdown', onPointer, passive)
    window.addEventListener('pointermove', onPointer, passive)
    window.addEventListener('pointerup', onPointer, passive)
    observer.observe(el)
    observer.observe(content)
    bottom = el.scrollHeight - height
    jump()
    return () => {
      stopGlide()
      listeners.abort()
      observer.disconnect()
    }
  }, [content])

  return { scrollRef, contentRef: setContent }
}
