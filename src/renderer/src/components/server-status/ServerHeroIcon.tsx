import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import type { gsap as Gsap } from 'gsap'
import { useLayoutEffect, useMemo, useRef } from 'react'
import type { Tone } from '../icon-badge/IconBadge'
import '../icon-badge/icon-badge.css'
import { HERO_ICON_VIEWBOX_SIZE, prepareHeroIconMorph, serverAsleepPath, serverHeroIconPath } from './server-hero-icon-shape'

const FULL_TURN = 360
const MS_PER_SECOND = 1000
const VIEW_BOX = `0 0 ${HERO_ICON_VIEWBOX_SIZE} ${HERO_ICON_VIEWBOX_SIZE}`

interface ServerHeroIconProps {
  icon: IconDefinition
  cutout?: IconDefinition
  tone: Tone
  isAsleep: boolean
  isSpinning?: boolean
}

function durationMs(styles: CSSStyleDeclaration, token: string) {
  const duration = styles.getPropertyValue(token).trim()
  return Number.parseFloat(duration) * (duration.endsWith('ms') ? 1 : MS_PER_SECOND)
}

type IconTarget = { path: string; isSpinning?: boolean }

export function ServerHeroIcon({ icon, cutout, tone, isAsleep, isSpinning }: ServerHeroIconProps) {
  const targetPath = useMemo(() => isAsleep ? serverAsleepPath() : serverHeroIconPath(icon, cutout), [icon, cutout, isAsleep])
  const initialPath = useRef(targetPath)
  const svgRef = useRef<SVGSVGElement>(null)
  const pathRef = useRef<SVGPathElement>(null)
  const updateMotion = useRef<((target: IconTarget) => void) | undefined>(undefined)

  useLayoutEffect(() => {
    const svg = svgRef.current
    const path = pathRef.current
    if (!svg || !path) return
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let latest: IconTarget = { path: initialPath.current }
    let settledPath: string | undefined = path.getAttribute('d') ?? undefined
    let activeTarget: IconTarget | undefined
    let frame: number | undefined
    let disposed = false
    let engine: typeof import('./server-hero-morph') | undefined
    let loadingEngine = false
    let failedEngine = false
    let morph: ReturnType<typeof Gsap.to> | undefined
    let rotation: { animation: Animation; from: number; to: number } | undefined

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
      const duration = durationMs(styles, '--duration-server-icon-morph')
      if (reducedMotion.matches || !duration || failedEngine) {
        morph?.kill()
        cancelRotation()
        path.setAttribute('d', target.path)
        settledPath = target.path
        activeTarget = undefined
        return
      }
      if (!engine) {
        if (loadingEngine) return
        loadingEngine = true
        void import('./server-hero-morph').then((module) => {
          engine = module
          schedule()
        }).catch((error) => {
          console.warn('Transição do ícone indisponível', error)
          failedEngine = true
          schedule()
        })
        return
      }
      if (activeTarget?.path === target.path && activeTarget.isSpinning === target.isSpinning) return
      activeTarget = target
      morph?.kill()
      const angle = cancelRotation()
      const aligned = Math.round(angle / FULL_TURN) * FULL_TURN
      const hasNewShape = path.getAttribute('d') !== target.path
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
      if (!hasNewShape) settledPath = target.path
      if (angle !== aligned) {
        const ease = styles.getPropertyValue('--ease-standard').trim()
        const animation = svg.animate([{ transform: `rotate(${angle}deg)` }, { transform: `rotate(${aligned}deg)` }],
          { duration, easing: ease })
        rotation = { animation, from: angle, to: aligned }
        if (!hasNewShape) animation.onfinish = startSpin
      } else if (!hasNewShape) {
        startSpin()
      }

      if (hasNewShape) {
        const precompile = prepareHeroIconMorph(settledPath, target.path)
        settledPath = undefined
        morph = engine.gsap.to(path, {
          duration: duration / MS_PER_SECOND,
          ease: styles.getPropertyValue('--ease-server-icon-morph').trim(),
          morphSVG: { shape: target.path, precompile },
          onComplete: () => {
            settledPath = target.path
            startSpin()
          }
        })
      }
    }

    const schedule = () => {
      if (frame === undefined && !disposed) frame = requestAnimationFrame(animate)
    }
    updateMotion.current = (target) => {
      latest = target
      schedule()
    }
    reducedMotion.addEventListener('change', schedule)
    return () => {
      disposed = true
      updateMotion.current = undefined
      reducedMotion.removeEventListener('change', schedule)
      if (frame !== undefined) cancelAnimationFrame(frame)
      morph?.kill()
      cancelRotation()
    }
  }, [])

  useLayoutEffect(() => {
    updateMotion.current?.({ path: targetPath, isSpinning })
  }, [targetPath, isSpinning])

  return (
    <div className="icon-badge server-hero-icon" data-size="state" data-tone={tone} data-asleep={isAsleep || undefined}>
      <svg ref={svgRef} viewBox={VIEW_BOX} aria-hidden="true" fill="currentColor" fillRule="evenodd">
        <path ref={pathRef} d={initialPath.current} />
      </svg>
      {isAsleep && <span className="server-hero-asleep-animation" />}
    </div>
  )
}
