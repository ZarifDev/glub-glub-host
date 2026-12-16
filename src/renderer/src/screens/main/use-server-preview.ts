import { useEffect, useState } from 'react'
import type { HostingMode } from '../../../../shared/contract'
import { isPreviewTransfer, PREVIEW_STATES, previewSnapshot, type PreviewState } from './preview-states'

const PHASE_DURATION_MS = 1_600
const TRANSFER_DURATION_MS = 5_000
const PROGRESS_REFRESH_MS = 150
const EXAMPLE_COMPLETION = 0.46
const STOP_SEQUENCE: PreviewState[] = ['stopping', 'backup', 'saving', 'idle']

export function useServerPreview(playerName: string, isHome: boolean) {
  const [sequence, setSequence] = useState<PreviewState[]>([])
  const [completion, setCompletion] = useState(EXAMPLE_COMPLETION)
  const [isConfirming, setIsConfirming] = useState(false)
  const [startedAt, setStartedAt] = useState('')
  const state = isHome ? sequence[0] : undefined

  useEffect(() => {
    if (isHome) return
    setSequence([])
    setIsConfirming(false)
  }, [isHome])

  useEffect(() => {
    if (!state || sequence.length < 2) return
    const isTransfer = isPreviewTransfer(state)
    const duration = isTransfer ? TRANSFER_DURATION_MS : PHASE_DURATION_MS
    const start = performance.now()
    const progress = isTransfer
      ? setInterval(() => setCompletion(Math.min(1, (performance.now() - start) / duration)), PROGRESS_REFRESH_MS)
      : undefined
    const advance = setTimeout(() => {
      setCompletion(0)
      setSequence(sequence.slice(1))
    }, duration)
    return () => {
      clearInterval(progress)
      clearTimeout(advance)
    }
  }, [sequence, state])

  const choose = (value: string) => {
    const chosen = PREVIEW_STATES.find((option) => option.value === value)
    if (!chosen) return
    setIsConfirming(false)
    setCompletion(EXAMPLE_COMPLETION)
    setSequence([chosen.value])
  }
  const enter = () => {
    setStartedAt(new Date().toISOString())
    choose('idle')
  }
  const exit = () => {
    setSequence([])
    setIsConfirming(false)
  }
  const play = (mode: HostingMode) => {
    setStartedAt(new Date().toISOString())
    setCompletion(0)
    setSequence(['checking', 'downloading', 'starting', mode === 'lan' ? 'lan' : 'hosting'])
  }
  const stop = () => {
    setIsConfirming(false)
    setCompletion(0)
    setSequence(state === 'checking' || state === 'starting' ? ['idle'] : STOP_SEQUENCE)
  }

  return {
    state,
    snapshot: state ? previewSnapshot(state, playerName, startedAt, completion) : undefined,
    isConfirming,
    setIsConfirming,
    enter,
    exit,
    choose,
    play,
    stop
  }
}
