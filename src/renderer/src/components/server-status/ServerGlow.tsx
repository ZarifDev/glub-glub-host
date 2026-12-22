import { useEffect, useRef } from 'react'

import { createServerGlowRenderer } from './server-glow-renderer'
import { advanceGlowLoop, advanceGlowPhase, blendGlowAngle, glowFrameDelta } from './server-glow-flow'
import { defaultGlowTuning, GLOW_COLOR_ROLES, isAnimatedGlow, RADIANS_PER_DEGREE, resolveGlowPalette, type ServerGlowTuning } from './server-glow-tuning'

const EFFECT_KEYS = ['definition', 'color', 'yellow', 'saturation', 'position', 'softness', 'drift', 'size', 'stretch', 'formAngle', 'turbulence'] as const
const FORM_ANGLE_INDEX = EFFECT_KEYS.indexOf('formAngle')
const STRETCH_INDEX = EFFECT_KEYS.indexOf('stretch')
const EFFECT_UNIFORM_COMPONENTS = 12
const FULL_PERCENT = 100
const MAX_RENDER_WIDTH = 640
const STATE_BLEND_MS = 320
const POINTER_STRENGTH = 0.45
const POINTER_BLEND_MS = 90
const STATIC_TRAVEL = [0, 0] as const

function glowEffectValue(key: (typeof EFFECT_KEYS)[number], tuning: ServerGlowTuning) {
  return tuning[key] * (key === 'formAngle' ? RADIANS_PER_DEGREE : 1 / FULL_PERCENT)
}

function readColors(canvas: HTMLCanvasElement, appearance: string | undefined, palette?: ServerGlowTuning['palette']) {
  if (!appearance || !isAnimatedGlow(appearance)) return undefined
  const resolved = resolveGlowPalette(appearance, palette, getComputedStyle(canvas))
  const colors = GLOW_COLOR_ROLES.flatMap((role) => {
    const hex = resolved[role]
    return hex
      ? [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255)
      : []
  })
  return colors.length === GLOW_COLOR_ROLES.length * 3 ? colors : undefined
}

export function ServerGlow({ appearance, tuning }: { appearance: string; tuning?: ServerGlowTuning }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const tuningRef = useRef(tuning)
  const updatePlaybackRef = useRef<(() => void) | undefined>(undefined)
  const isActive = isAnimatedGlow(appearance)

  useEffect(() => {
    tuningRef.current = tuning
  }, [tuning])

  useEffect(() => {
    const canvas = canvasRef.current
    const hero = canvas?.parentElement
    if (!canvas || !hero) return
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let renderer: ReturnType<typeof createServerGlowRenderer>
    let frameId: number | undefined
    let isVisible = false
    let isUnavailable = false
    let previousFrame: number | undefined
    let morphPhase = 0
    let loopTravelPhase = 0
    let travelDirection = 0
    const travel: [number, number] = [0, 0]
    const travelAxis: [number, number] = [1, 0]
    let organicMix = 1
    let currentAppearance: string | undefined
    let currentPalette: ServerGlowTuning['palette']
    let baseline = defaultGlowTuning('open')
    let colors: ReturnType<typeof readColors>
    const palette = new Float32Array(GLOW_COLOR_ROLES.length * 3)
    const effects = new Float32Array(EFFECT_UNIFORM_COMPONENTS)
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
      const elapsed = glowFrameDelta(now, previousFrame)
      previousFrame = now
      const nextAppearance = canvas.dataset.appearance
      if (!nextAppearance || !isAnimatedGlow(nextAppearance)) {
        pause()
        return
      }
      if (nextAppearance !== currentAppearance && nextAppearance && isAnimatedGlow(nextAppearance)) baseline = defaultGlowTuning(nextAppearance)
      const activeTuning = tuningRef.current ?? baseline
      const isStatic = activeTuning.playback === 'static'

      if (currentAppearance !== nextAppearance || currentPalette !== activeTuning.palette) {
        currentAppearance = nextAppearance
        currentPalette = activeTuning.palette
        const nextColors = readColors(canvas, currentAppearance, currentPalette)
        if (nextColors && !colors) {
          palette.set(nextColors)
          warp = activeTuning.baseWarp * activeTuning.shape / FULL_PERCENT
          travelDirection = activeTuning.direction * RADIANS_PER_DEGREE
          EFFECT_KEYS.forEach((key, index) => { effects[index] = glowEffectValue(key, activeTuning) })
          organicMix = activeTuning.playback === 'loop' ? 0 : 1
        }
        colors = nextColors
      }
      if (!colors || !renderer) {
        fallBack()
        return
      }
      const blend = 1 - Math.exp(-elapsed / STATE_BLEND_MS)
      for (let index = 0; index < palette.length; index++) palette[index] += (colors[index] - palette[index]) * blend
      const pointerStrength = isStatic ? 0 : pointerTarget[2] * activeTuning.pointer / FULL_PERCENT
      const pointerBlend = 1 - Math.exp(-elapsed / POINTER_BLEND_MS)
      pointer[0] += (pointerTarget[0] - pointer[0]) * pointerBlend
      pointer[1] += (pointerTarget[1] - pointer[1]) * pointerBlend
      pointer[2] += (pointerStrength - pointer[2]) * pointerBlend
      for (const [index, key] of EFFECT_KEYS.entries()) {
        const target = glowEffectValue(key, activeTuning)
        effects[index] = key === 'formAngle'
          ? blendGlowAngle(effects[index], target, blend)
          : effects[index] + (target - effects[index]) * blend
      }
      warp += (activeTuning.baseWarp * activeTuning.shape / FULL_PERCENT - warp) * blend
      travelDirection = blendGlowAngle(travelDirection, activeTuning.direction * RADIANS_PER_DEGREE, blend)
      const heading = travelDirection - effects[FORM_ANGLE_INDEX]
      travelAxis[0] = Math.cos(heading)
      travelAxis[1] = Math.sin(heading)
      if (!isStatic) {
        const organicTarget = activeTuning.playback === 'continuous' ? 1 : 0
        organicMix += (organicTarget - organicMix) * blend
        morphPhase = advanceGlowLoop(morphPhase, elapsed, activeTuning.morphSpeed)
        loopTravelPhase = advanceGlowLoop(loopTravelPhase, elapsed, activeTuning.speed)
        const stretch = 0.45 + 0.55 * effects[STRETCH_INDEX]
        travel[0] = advanceGlowPhase(travel[0], elapsed, activeTuning.speed * travelAxis[0] / stretch)
        travel[1] = advanceGlowPhase(travel[1], elapsed, activeTuning.speed * travelAxis[1])
      }

      renderer.draw({
        palette, warp, pointer, effects, travelAxis,
        morphPhase: isStatic ? 0 : morphPhase,
        loopTravelPhase: isStatic ? 0 : loopTravelPhase,
        travel: isStatic ? STATIC_TRAVEL : travel,
        organicMix: isStatic ? 1 : organicMix
      })
      if (!canvas.dataset.ready) canvas.dataset.ready = 'true'
    }

    const updatePlayback = () => {
      const hasGlow = isAnimatedGlow(canvas.dataset.appearance ?? '')
      if (!hasGlow || reducedMotion.matches) delete canvas.dataset.ready
      if (!hasGlow || !isVisible || document.hidden || reducedMotion.matches || isUnavailable) {
        pause()
        return
      }
      renderer ??= createServerGlowRenderer(canvas)
      if (!renderer) {
        fallBack()
        return
      }
      if (frameId === undefined) frameId = requestAnimationFrame(draw)
    }

    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      const scale = Math.min(1, MAX_RENDER_WIDTH / Math.max(1, width))
      const renderWidth = Math.max(1, Math.round(width * scale))
      const renderHeight = Math.max(1, Math.round(height * scale))
      if (canvas.width === renderWidth && canvas.height === renderHeight) return
      canvas.width = renderWidth
      canvas.height = renderHeight
      // Resizing wipes the canvas and this runs after the frame's drawing: left for the next one, it is painted black.
      if (canvas.dataset.ready) renderer?.redraw()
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
      canvas.dataset.fallback = 'true'
      pause()
    }
    const contextLost = (event: Event) => {
      event.preventDefault()
      fallBack()
    }
    const restore = () => {
      renderer = undefined
      isUnavailable = false
      delete canvas.dataset.fallback
      updatePlayback()
    }

    updatePlaybackRef.current = updatePlayback
    resize.observe(canvas)
    visibility.observe(canvas)
    document.addEventListener('visibilitychange', updatePlayback)
    reducedMotion.addEventListener('change', updatePlayback)
    hero.addEventListener('pointermove', pointAt)
    hero.addEventListener('pointerleave', releasePointer)
    canvas.addEventListener('webglcontextlost', contextLost)
    canvas.addEventListener('webglcontextrestored', restore)
    return () => {
      updatePlaybackRef.current = undefined
      pause()
      resize.disconnect()
      visibility.disconnect()
      document.removeEventListener('visibilitychange', updatePlayback)
      reducedMotion.removeEventListener('change', updatePlayback)
      hero.removeEventListener('pointermove', pointAt)
      hero.removeEventListener('pointerleave', releasePointer)
      canvas.removeEventListener('webglcontextlost', contextLost)
      canvas.removeEventListener('webglcontextrestored', restore)
      delete canvas.dataset.ready
      delete canvas.dataset.fallback
      renderer?.dispose()
    }
  }, [])

  useEffect(() => {
    updatePlaybackRef.current?.()
  }, [isActive])

  return <canvas ref={canvasRef} className="server-hero-glow" data-appearance={appearance} aria-hidden="true" />
}
