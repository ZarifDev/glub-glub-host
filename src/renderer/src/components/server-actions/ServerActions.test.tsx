import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import type { SessionStatus } from '../../../../shared/contract'
import { CHECKING_SYNC_STATUS, IDLE_SESSION_STATUS } from '../../../../shared/initial-states'
import type { OfferedRecovery } from '../recovery-row/recovery-actions'
import { describeServerHero } from '../server-status/describe-server-hero'
import { ServerActions } from './ServerActions'

vi.mock('../../app/glub-glub-host', () => ({ hostApi: {} }))

const render = (status: SessionStatus, requiredRecovery?: OfferedRecovery) => renderToStaticMarkup(
  <ServerActions status={status} sync={CHECKING_SYNC_STATUS} isPlayBlocked={false} requiredRecovery={requiredRecovery} isPlayBusy={false} isStopBusy={false}
    isCancelBusy={false} isSimulating={false} canClose onPlay={vi.fn()} onStop={vi.fn()} onCancelTransfer={vi.fn()} onClose={vi.fn()} />
)

it('says it is canceling, not stopping, on the button and on the hero', () => {
  const status = { ...IDLE_SESSION_STATUS, phase: 'stopping' as const, message: 'Cancelando' }
  const html = render(status)
  expect(html).toContain('Cancelando')
  expect(html).not.toContain('Parando')
  expect(describeServerHero(status, CHECKING_SYNC_STATUS).feedback).toBe('Cancelando')
})

it('offers the launcher and a plain stop while LAN waits for the player, but not while it is still opening', () => {
  const opening = { ...IDLE_SESSION_STATUS, phase: 'starting' as const }
  expect(render(opening)).toContain('Cancelar abertura')
  expect(render(opening)).toContain('data-variant="surface"')

  const waiting = { ...opening, isWaitingForPlayer: true }
  expect(render(waiting)).toContain('>Parar<')
  expect(render(waiting)).toContain('data-variant="primary"')
  expect(describeServerHero(waiting, CHECKING_SYNC_STATUS)).toMatchObject({ icon: { iconName: 'earth-americas' }, isSpinning: false })
})

it('brings the game back instead of opening another while the server goes on without its window', () => {
  const hidden = { ...IDLE_SESSION_STATUS, phase: 'hosting' as const, repo: { owner: 'ana', name: 'mundo' }, isGameHidden: true }
  expect(render(hidden)).toContain('Voltar ao jogo')
  expect(render(hidden)).toContain('>Parar<')
  expect(render(hidden)).not.toContain('Abrir no')
  expect(render({ ...hidden, isGameHidden: false })).not.toContain('Voltar ao jogo')
})

it('offers what is missing in place of opening the server, and never over one already open', () => {
  const chooseFolder: OfferedRecovery = { action: 'choose-minecraft-folder', onClick: vi.fn() }
  const blocked = render(IDLE_SESSION_STATUS, chooseFolder)
  expect(blocked).toContain('Escolher pasta')
  expect(blocked).not.toContain('Ligar Servidor')
  expect(blocked).toMatch(/data-variant="neutral-secondary"[^>]*disabled/)
  expect(render(IDLE_SESSION_STATUS)).toContain('Ligar Servidor')
  expect(render({ ...IDLE_SESSION_STATUS, phase: 'hosting' }, chooseFolder)).not.toContain('Escolher pasta')
})
