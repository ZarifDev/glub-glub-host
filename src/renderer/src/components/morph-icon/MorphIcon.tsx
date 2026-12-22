import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import type { gsap as Gsap } from 'gsap'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { COLLAPSED_ICON_PATH, getIconPath, ICON_VIEWBOX_SIZE, prepareIconMorph } from './icon-path'
import './morph-icon.css'

const FULL_TURN = 360
const MS_PER_SECOND = 1000
const VIEW_BOX = `0 0 ${ICON_VIEWBOX_SIZE} ${ICON_VIEWBOX_SIZE}`

interface MorphIconProps {
  icon?: IconDefinition
  cutout?: IconDefinition
  outline?: string
  className?: string
  isSpinning?: boolean
  /** The icon reached its shape and stands still. */
  onSettle?: () => void
}

function durationMs(styles: CSSStyleDeclaration, token: string) {
  const duration = styles.getPropertyValue(token).trim()
  return Number.parseFloat(duration) * (duration.endsWith('ms') ? 1 : MS_PER_SECOND)
}

type IconTarget = { path: string; isSpinning: boolean }

export function MorphIcon({ icon, cutout, outline, className, isSpinning = false, onSettle }: MorphIconProps) {
  const targetPath = useMemo(() => outline ?? (icon ? getIconPath(icon, cutout) : COLLAPSED_ICON_PATH), [icon, cutout, outline])
  const initialPath = useRef(targetPath)
  const svgRef = useRef<SVGSVGElement>(null)
  const pathRef = useRef<SVGPathElement>(null)
  const settleListener = useRef(onSettle)
  const updateMotion = useRef<((target: IconTarget) => void) | undefined>(undefined)

  useLayoutEffect(() => {
    const svg = svgRef.current
    const path = pathRef.current
    if (!svg || !path) return
    let reducedMotion: MediaQueryList | undefined
    let latest: IconTarget = { path: initialPath.current, isSpinning: false }
    let settledPath: string | undefined = path.getAttribute('d') ?? undefined
    let activeTarget: IconTarget | undefined
    let frame: number | undefined
    let disposed = false
    let engine: typeof import('./morph-engine') | undefined
    let loadingEngine = false
    let failedEngine = false
    let morph: ReturnType<typeof Gsap.to> | undefined
    let rotation: { animation: Animation; from: number; to: number } | undefined

    const settle = (path: string) => {
      settledPath = path
      // Another icon may have been asked for since.
      if (latest.path === path) settleListener.current?.()
    }

    const cancelRotation = () => {
      const progress = rotation?.animation.effect?.getComputedTiming().progress
      const angle = rotation && progress != null ? rotation.from + (rotation.to - rotation.from) * progress : 0
      rotation?.animation.cancel()
      rotation = undefined
      return angle
    }

    const animate = () => {
      frame = undefined
      const target = latest
      const styles = getComputedStyle(svg)
      const duration = durationMs(styles, '--duration-icon-morph')
      if (reducedMotion?.matches || !duration || failedEngine) {
        morph?.kill()
        cancelRotation()
        path.setAttribute('d', target.path)
        activeTarget = undefined
        settle(target.path)
        return
      }
      const hasNewShape = path.getAttribute('d') !== target.path
      if (!engine && hasNewShape) {
        if (loadingEngine) return
        loadingEngine = true
        void import('./morph-engine').then((module) => {
          engine = module
          schedule()
        }).catch((error) => {
          console.warn('Transição do ícone indisponível', error)
          failedEngine = true
          schedule()
        })
        return
      }
      if (activeTarget?.path === target.path && activeTarget.isSpinning === target.isSpinning) {
        if (settledPath === target.path) settle(target.path)
        return
      }
      activeTarget = target
      morph?.kill()
      const angle = cancelRotation()
      const aligned = Math.round(angle / FULL_TURN) * FULL_TURN
      const startSpin = () => {
        if (disposed || activeTarget !== target) return
        const spinDuration = durationMs(styles, '--duration-indeterminate')
        if (target.isSpinning && spinDuration) {
          const start = cancelRotation()
          const end = start + FULL_TURN
          rotation = {
            animation: svg.animate([{ transform: `rotate(${start}deg)` }, { transform: `rotate(${end}deg)` }],
              { duration: spinDuration, iterations: Infinity }),
            from: start, to: end
          }
        }
      }
      if (!hasNewShape) settle(target.path)
      if (angle !== aligned) {
        const ease = styles.getPropertyValue('--ease-standard').trim()
        const animation = svg.animate([{ transform: `rotate(${angle}deg)` }, { transform: `rotate(${aligned}deg)` }],
          { duration, easing: ease })
        rotation = { animation, from: angle, to: aligned }
        if (!hasNewShape) animation.onfinish = startSpin
      } else if (!hasNewShape) {
        startSpin()
      }

      if (hasNewShape && engine) {
        const precompile = prepareIconMorph(settledPath, target.path)
        settledPath = undefined
        morph = engine.gsap.to(path, {
          duration: duration / MS_PER_SECOND,
          ease: styles.getPropertyValue('--ease-icon-morph').trim(),
          morphSVG: { shape: target.path, precompile },
          onComplete: () => {
            startSpin()
            settle(target.path)
          }
        })
      }
    }

    const schedule = () => {
      if (frame === undefined && !disposed) frame = requestAnimationFrame(animate)
    }
    updateMotion.current = (target) => {
      if (latest.path === target.path && latest.isSpinning === target.isSpinning) return
      if (!reducedMotion) {
        reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
        reducedMotion.addEventListener('change', schedule)
      }
      latest = target
      schedule()
    }
    return () => {
      disposed = true
      updateMotion.current = undefined
      reducedMotion?.removeEventListener('change', schedule)
      if (frame !== undefined) cancelAnimationFrame(frame)
      morph?.kill()
      cancelRotation()
    }
  }, [])

  useLayoutEffect(() => {
    settleListener.current = onSettle
  }, [onSettle])

  useLayoutEffect(() => {
    updateMotion.current?.({ path: targetPath, isSpinning })
  }, [targetPath, isSpinning])

  return (
    <svg className={className ? `morph-icon ${className}` : 'morph-icon'} ref={svgRef} data-empty={targetPath === COLLAPSED_ICON_PATH || undefined}
      viewBox={VIEW_BOX} aria-hidden="true" fill="currentColor" fillRule="evenodd">
      <path ref={pathRef} d={initialPath.current} />
    </svg>
  )
}
