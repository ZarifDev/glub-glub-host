import { useEffect, useState } from 'react'
import type { SessionStatus } from '../../../shared/contract'
import { mineServer } from '../mine-server'

const IDLE_STATUS: SessionStatus = { phase: 'idle', players: [] }

export function useSessionStatus(): SessionStatus {
  const [status, setStatus] = useState(IDLE_STATUS)
  useEffect(() => mineServer.onStatus(setStatus), [])
  return status
}
