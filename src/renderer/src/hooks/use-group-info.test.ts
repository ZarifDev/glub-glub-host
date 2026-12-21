import { expect, it, vi } from 'vitest'
import type { GroupInfo } from '../../../shared/contract'
import { CachedGroupInfo } from './use-group-info'

const getGroupInfo = vi.hoisted(() => vi.fn())
vi.mock('../app/glub-glub-host', () => ({ hostApi: { getGroupInfo }, describeError: (error: Error) => error.message }))

const info = (minecraftVersion: string) => ({ minecraftVersion }) as GroupInfo
const repo = { owner: 'ana', name: 'mundo' }

it('reads again when the group changes while a read is on its way', async () => {
  let answer: (value: GroupInfo) => void = () => undefined
  getGroupInfo.mockReturnValueOnce(new Promise<GroupInfo>((resolve) => (answer = resolve))).mockResolvedValueOnce(info('depois'))
  const group = new CachedGroupInfo(repo)
  group.refresh()
  group.invalidate()
  answer(info('antes'))
  await vi.waitFor(() => expect(group.read()?.minecraftVersion).toBe('depois'))
})

it('keeps the failure of the first read until something is read', async () => {
  getGroupInfo.mockRejectedValueOnce(new Error('Sem conexão')).mockResolvedValueOnce(info('lida'))
  const group = new CachedGroupInfo(repo)
  group.refresh()
  await vi.waitFor(() => expect(group.readError()).toBe('Sem conexão'))
  group.invalidate()
  await vi.waitFor(() => expect(group.read()?.minecraftVersion).toBe('lida'))
  expect(group.readError()).toBeUndefined()
})
