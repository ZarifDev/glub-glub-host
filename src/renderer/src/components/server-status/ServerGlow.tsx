import { useEffect, useRef } from 'react'

import { createServerGlowRenderer } from './server-glow-renderer'

const PALETTE_ROLES = ['backdrop', 'ambient', 'crest', 'light'] as const
const FRAME_INTERVAL_MS = 32
const MAX_RENDER_WIDTH = 640
const STATE_BLEND_MS = 320
const TWO_PI = 2 * Math.PI
const POINTER_STRENGTH = 0.45
const POINTER_RESPONSE = 0.17
const MOTION = {
  open: { palette: 'open', speed: 0.48, warp: 0.065 },
  starting: { palette: 'transfer', speed: 1.2, warp: 0.13 },
  transfer: { palette: 'transfer', speed: 1.65, warp: 0.16 },
  stopping: { palette: 'stopping', speed: -1.1, warp: 0.12 }
}

function readMotion(canvas: HTMLCanvasElement, appearance?: string) {
  const motion = MOTION[appearance as keyof typeof MOTION]
  if (!motion) return undefined
  const styles = getComputedStyle(canvas)
  const colors = PALETTE_ROLES.flatMap((role) => {
    const hex = styles.getPropertyValue(`--server-${motion.palette}-${role}`).trim()
    return /^#[0-9a-f]{6}$/i.test(hex)
      ? [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255)
      : []
  })
  return colors.length === PALETTE_ROLES.length * 3 ? { ...motion, colors } : undefined
}

export function ServerGlow({ appearance }: { appearance: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const isActive = appearance !== 'neutral'

  useEffect(() => {
    const canvas = canvasRef.current
    const hero = canvas?.parentElement
    if (!isActive || !canvas || !hero) return
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let renderer: ReturnType<typeof createServerGlowRenderer>
    let frameId: number | undefined
    let isVisible = false
    let isUnavailable = false
    let previousFrame: number | undefined
    let phase = 0
    let currentAppearance: string | undefined
    let motion: ReturnType<typeof readMotion>
    let palette = new Float32Array(PALETTE_ROLES.length * 3)
    let speed = 0
    let warp = 0
    const pointer = new Float32Array([0.5, 0.5, 0])
    const pointerTarget = new Float32Array(pointer)

    const pause = () => {
      if (frameId !== undefined) cancelAnimationFrame(frameId)
      frameId = undefined
      previousFrame = undefined
    }

    const draw = (now: number) => {
      frameId = requestAnimationFrame(draw)
      const elapsed = previousFrame === undefined ? FRAME_INTERVAL_MS : now - previousFrame
      if (elapsed < FRAME_INTERVAL_MS) return

      if (currentAppearance !== canvas.dataset.appearance) {
        currentAppearance = canvas.dataset.appearance
        const nextMotion = readMotion(canvas, currentAppearance)
        if (nextMotion && !motion) {
          palette.set(nextMotion.colors)
          speed = nextMotion.speed
          warp = nextMotion.warp
        }
        motion = nextMotion
      }
      if (!motion || !renderer) return
      previousFrame = now

      const frameTime = Math.min(elapsed, FRAME_INTERVAL_MS * 2)
      const blend = 1 - Math.exp(-frameTime / STATE_BLEND_MS)
      for (let index = 0; index < palette.length; index++) palette[index] += (motion.colors[index] - palette[index]) * blend
      for (let index = 0; index < pointer.length; index++) pointer[index] += (pointerTarget[index] - pointer[index]) * POINTER_RESPONSE
      speed += (motion.speed - speed) * blend
      warp += (motion.warp - warp) * blend
      phase = (phase + speed * frameTime / 1_000) % TWO_PI

      renderer.draw(palette, phase, warp, pointer)
      canvas.dataset.ready = 'true'
    }

    const updatePlayback = () => {
      if (reducedMotion.matches) delete canvas.dataset.ready
      if (!isVisible || document.hidden || reducedMotion.matches || isUnavailable) {
        pause()
        return
      }
      renderer ??= createServerGlowRenderer(canvas)
      isUnavailable = !renderer
      if (!isUnavailable && frameId === undefined) frameId = requestAnimationFrame(draw)
    }

    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      const scale = Math.min(1, MAX_RENDER_WIDTH / Math.max(1, width))
      canvas.width = Math.max(1, Math.round(width * scale))
      canvas.height = Math.max(1, Math.round(height * scale))
    })
    const visibility = new IntersectionObserver(([entry]) => {
      isVisible = entry.isIntersecting
      updatePlayback()
    })
    const pointAt = (event: PointerEvent) => {
      if (frameId === undefined || event.pointerType === 'touch') return
      const bounds = hero.getBoundingClientRect()
      if (!bounds.width || !bounds.height) return
      pointerTarget[0] = (event.clientX - bounds.left) / bounds.width
      pointerTarget[1] = 1 - (event.clientY - bounds.top) / bounds.height
      pointerTarget[2] = POINTER_STRENGTH
    }
    const releasePointer = () => { pointerTarget[2] = 0 }
    const fallBack = () => {
      isUnavailable = true
      delete canvas.dataset.ready
      pause()
    }

    resize.observe(canvas)
    visibility.observe(canvas)
    document.addEventListener('visibilitychange', updatePlayback)
    reducedMotion.addEventListener('change', updatePlayback)
    hero.addEventListener('pointermove', pointAt)
    hero.addEventListener('pointerleave', releasePointer)
    canvas.addEventListener('webglcontextlost', fallBack)
    return () => {
      pause()
      resize.disconnect()
      visibility.disconnect()
      document.removeEventListener('visibilitychange', updatePlayback)
      reducedMotion.removeEventListener('change', updatePlayback)
      hero.removeEventListener('pointermove', pointAt)
      hero.removeEventListener('pointerleave', releasePointer)
      canvas.removeEventListener('webglcontextlost', fallBack)
      delete canvas.dataset.ready
      renderer?.dispose()
    }
  }, [isActive])

  return <canvas ref={canvasRef} className="server-hero-glow" data-appearance={appearance} aria-hidden="true" />
}
