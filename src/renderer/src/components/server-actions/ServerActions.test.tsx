import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { CHECKING_SYNC_STATUS, IDLE_SESSION_STATUS } from '../../../../shared/initial-states'
import { describeServerHero } from '../server-status/describe-server-hero'
import { ServerActions } from './ServerActions'

vi.mock('../../app/glub-glub-host', () => ({ hostApi: {} }))

it('says it is canceling, not stopping, on the button and on the hero', () => {
  const status = { ...IDLE_SESSION_STATUS, phase: 'stopping' as const, message: 'Cancelando' }
  const html = renderToStaticMarkup(
    <ServerActions status={status} sync={CHECKING_SYNC_STATUS} isPlayBlocked={false} isPlayBusy={false} isStopBusy
      isCancelBusy={false} isSimulating={false} canClose onPlay={vi.fn()} onStop={vi.fn()} onCancelTransfer={vi.fn()} onClose={vi.fn()} />
  )
  expect(html).toContain('Cancelando')
  expect(html).not.toContain('Parando')
  expect(describeServerHero(status, CHECKING_SYNC_STATUS).feedback).toBe('Cancelando')
})
