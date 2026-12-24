import { expect, it, vi } from 'vitest'
import { withMods } from './use-server-draft'

vi.mock('../../app/glub-glub-host', () => ({ hostApi: {} }))

const pack = (path: string) => ({ path, name: path, isPack: true })
const single = (path: string) => ({ path, name: path, isPack: false })

it('keeps one modpack, always first, and each single mod once', () => {
  const chosen = withMods([], [single('a.jar'), pack('velho')])
  expect(chosen.map(({ path }) => path)).toEqual(['velho', 'a.jar'])
  expect(withMods(chosen, [single('a.jar'), single('b.jar'), pack('novo.zip')]).map(({ path }) => path)).toEqual(['novo.zip', 'a.jar', 'b.jar'])
})
