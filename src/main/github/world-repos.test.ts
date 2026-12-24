import { afterEach, expect, it, vi } from 'vitest'
import { createWorldRepo, toRepoName } from './world-repos'

afterEach(() => vi.unstubAllGlobals())

it('names the repository as GitHub would, so a repeated name is seen before it is refused', () => {
  expect(toRepoName('Novo servidor')).toBe('Novo-servidor')
  expect(toRepoName('Aventura épica!')).toBe('Aventura-epica-')
  expect(toRepoName('мир')).toBe('servidor')
  expect(toRepoName('casa.git')).toBe('casa')
  expect(toRepoName('a'.repeat(200))).toHaveLength(90)
})

it('creates a second server with the suggested name under another one', async () => {
  const names = ['Novo-servidor']
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (init.method === 'POST') {
      const { name } = JSON.parse(String(init.body)) as { name: string }
      return Response.json({ name, private: true, owner: { login: 'ana' } })
    }
    const name = decodeURIComponent(url.split('/').pop()!)
    return names.includes(name) ? Response.json({ name, private: true, owner: { login: 'ana' } }) : Response.json({}, { status: 404 })
  })
  expect(await createWorldRepo('Novo servidor', 'ana', { token: 'teste', onUnauthorized: vi.fn() })).toEqual({ owner: 'ana', name: 'Novo-servidor-2' })
})
