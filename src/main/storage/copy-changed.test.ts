import { mkdir, mkdtemp, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { copyChangedFiles } from './copy-changed'

it('leaves the target as a full copy would, writing only what differs', async () => {
  const root = await mkdtemp(join(tmpdir(), 'copy-'))
  const [from, to] = [join(root, 'from'), join(root, 'to')]
  await mkdir(join(from, 'sub'), { recursive: true })
  await writeFile(join(from, 'same.txt'), 'same')
  await writeFile(join(from, 'sub', 'edited.txt'), 'pack')
  const copy = () => copyChangedFiles(from, to, new AbortController().signal)
  await copy()
  const before = (await stat(join(to, 'same.txt'))).ctimeMs
  // The server rewrote one, with the same size, and has a file of its own.
  await writeFile(join(to, 'sub', 'edited.txt'), 'serv')
  await utimes(join(to, 'sub', 'edited.txt'), new Date(), new Date(Date.now() + 60_000))
  await writeFile(join(to, 'own.txt'), 'own')
  await copy()
  expect(await readFile(join(to, 'sub', 'edited.txt'), 'utf8')).toBe('pack')
  expect(await readFile(join(to, 'own.txt'), 'utf8')).toBe('own')
  expect((await stat(join(to, 'same.txt'))).ctimeMs).toBe(before)
  await rm(root, { recursive: true })
})
