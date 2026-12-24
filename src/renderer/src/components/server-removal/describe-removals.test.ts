import { expect, it, vi } from 'vitest'
import type { Group } from '../../../../shared/contract'
import { describeRemovals } from './describe-removals'
import type { ServerRemoval } from './use-server-removal'

const removal = { leaveServer: vi.fn(), deleteServer: vi.fn() } as unknown as ServerRemoval
const server: Group = { owner: 'ana', name: 'casa', radminNetwork: 'rede', radminPassword: '' }

it('only offers the owner to delete for everyone, and what goes away', () => {
  expect(describeRemovals(server, false, removal).map(({ label }) => label)).toEqual(['Sair da rede'])
  const [leaving, deletion] = describeRemovals(server, true, removal)
  for (const lost of ['mundo', 'mods', 'backups', 'rede', 'para todos', 'deste PC']) expect(deletion.warning).toContain(lost)
  expect(leaving.warning).not.toContain('código')
  expect(describeRemovals({ ...server, driveFolderId: 'pasta' }, true, removal)[0].warning).toContain('Copie o código')
  leaving.onConfirm()
  expect(removal.deleteServer).not.toHaveBeenCalled()
  deletion.onConfirm()
  expect(removal.deleteServer).toHaveBeenCalledWith(server)
})
