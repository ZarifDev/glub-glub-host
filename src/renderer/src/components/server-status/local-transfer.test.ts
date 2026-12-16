import { describe, expect, it } from 'vitest'
import { describeLocalTransfer } from './local-transfer'

describe('describeLocalTransfer', () => {
  it('uses the session download even while background sync reports an old status', () => {
    expect(describeLocalTransfer({ phase: 'downloading' }, { phase: 'retrying', isRefreshing: true })).toMatchObject({
      source: 'session', cancelLabel: 'Cancelar download'
    })
  })

  it('offers cancellation for the upload only once the local backup is done', () => {
    expect(describeLocalTransfer({ phase: 'saving', isBackingUp: true }, { phase: 'uploading' })).toBeUndefined()
    expect(describeLocalTransfer({ phase: 'saving' }, { phase: 'up-to-date' })).toMatchObject({ cancelLabel: 'Cancelar envio' })
  })

  it('never offers to cancel a remote host or uses stale sync during local hosting', () => {
    expect(describeLocalTransfer({ phase: 'remote-host' }, { phase: 'uploading' })).toBeUndefined()
    expect(describeLocalTransfer({ phase: 'hosting' }, { phase: 'downloading' })).toBeUndefined()
  })

  it('offers cancellation for an active background transfer', () => {
    expect(describeLocalTransfer({ phase: 'idle' }, { phase: 'uploading' })).toMatchObject({ source: 'sync' })
  })
})
