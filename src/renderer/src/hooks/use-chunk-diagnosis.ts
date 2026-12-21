import { useState } from 'react'
import type { WorldRepo } from '../../../shared/contract'
import { hostApi } from '../app/glub-glub-host'
import { useSubscription } from './use-subscription'
import { useAsyncAction } from './use-async-action'

export function useChunkDiagnosis(host?: WorldRepo) {
  const [report, setReport] = useState<string>()
  const { isBusy, errorMessage, run } = useAsyncAction()
  const recording = useSubscription(hostApi.onChunkRecording, undefined)
  const marker = useAsyncAction()
  const [marks, setMarks] = useState(0)
  const mark = recording && host ? () => marker.run(async () => setMarks(await hostApi.markStall(recording))) : undefined
  const record = () => run(async () => {
    setMarks(0)
    if (!host) return
    setReport(undefined)
    setReport(await hostApi.diagnoseChunks(host))
  })
  return { isBusy, errorMessage: errorMessage ?? (recording ? marker.errorMessage : undefined), report, record: host ? record : undefined, mark, marks }
}
