import { useState } from 'react'
import type { WorldRepo } from '../../../shared/contract'
import { hostApi } from '../app/glub-glub-host'
import { useAsyncAction } from './use-async-action'

export function useChunkDiagnosis(host?: WorldRepo) {
  const [report, setReport] = useState<string>()
  const { isBusy, errorMessage, run } = useAsyncAction()
  const record = () => run(async () => {
    if (!host) return
    setReport(undefined)
    setReport(await hostApi.diagnoseChunks(host))
  })
  return { isBusy, errorMessage, report, record: host ? record : undefined }
}
