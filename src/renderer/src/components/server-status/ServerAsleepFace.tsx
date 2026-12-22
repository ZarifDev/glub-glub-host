import { useLayoutEffect, useRef } from 'react'
import asleepSvg from './server-asleep-animated.svg?raw'

const FACE = { __html: asleepSvg }

/** The sleeping face breathing. It starts from the still pose the icon ends in, and fades over the icon when it wakes. */
export function ServerAsleepFace({ isBreathing }: { isBreathing: boolean }) {
  const face = useRef<HTMLSpanElement>(null)
  const drawing = () => face.current?.querySelector('svg')

  useLayoutEffect(() => {
    if (!isBreathing) return
    drawing()?.setCurrentTime(0)
    drawing()?.unpauseAnimations()
  }, [isBreathing])
  // Unseen, it would keep the screen being redrawn.
  useLayoutEffect(() => {
    if (!isBreathing) drawing()?.pauseAnimations()
  }, [])

  return (
    <span
      className="server-asleep-face"
      ref={face}
      data-breathing={isBreathing || undefined}
      onTransitionEnd={() => {
        if (!isBreathing) drawing()?.pauseAnimations()
      }}
      dangerouslySetInnerHTML={FACE}
    />
  )
}
