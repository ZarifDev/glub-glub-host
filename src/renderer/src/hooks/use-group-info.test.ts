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

it('takes each local change over the last one, so two in a row are both kept', async () => {
  getGroupInfo.mockResolvedValueOnce({ mods: { added: [{ sha1: 'a' }, { sha1: 'b' }, { sha1: 'c' }] } })
  const group = new CachedGroupInfo(repo)
  group.refresh()
  await vi.waitFor(() => expect(group.read()).toBeDefined())
  const without = (sha1: string) => (current: GroupInfo): GroupInfo =>
    ({ ...current, mods: current.mods && { ...current.mods, added: current.mods.added.filter((mod) => mod.sha1 !== sha1) } })
  group.update(without('a'))
  group.update(without('b'))
  expect(group.read()?.mods?.added).toEqual([{ sha1: 'c' }])
})
