import { useEffect, useRef, useState } from 'react'
import type { TransferProgress } from '../../../shared/contract'

const SMOOTHING_WEIGHT = 0.3
const MILLISECONDS_PER_SECOND = 1000

interface Sample {
  doneBytes: number
  takenAt: number
}

export function useTransferSpeed(progress?: TransferProgress): number | undefined {
  const [bytesPerSecond, setBytesPerSecond] = useState<number>()
  const lastSample = useRef<Sample>(undefined)

  useEffect(() => {
    if (!progress) {
      lastSample.current = undefined
      setBytesPerSecond(undefined)
      return
    }
    const sample = { doneBytes: progress.doneBytes, takenAt: performance.now() }
    const previous = lastSample.current
    lastSample.current = sample
    if (!previous || sample.doneBytes < previous.doneBytes) return setBytesPerSecond(undefined)
    const seconds = (sample.takenAt - previous.takenAt) / MILLISECONDS_PER_SECOND
    if (seconds <= 0) return
    const instantSpeed = (sample.doneBytes - previous.doneBytes) / seconds
    setBytesPerSecond((current) =>
      current === undefined ? instantSpeed : current + SMOOTHING_WEIGHT * (instantSpeed - current)
    )
  }, [progress])

  return bytesPerSecond
}
