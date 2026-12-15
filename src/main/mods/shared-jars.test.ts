import { createHash } from 'node:crypto'
import { link, mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { ModFile } from '../../shared/contract'
import { copyFileAtomic } from '../storage/stored-file'
import { shareJarStorage } from './shared-jars'

const jar = (content: string): ModFile => ({ name: 'a.jar', size: content.length, sha1: createHash('sha1').update(content).digest('hex'), url: 'https://x', isClientOnly: false })

let root: string
let dirs: string[]
const jarPath = (index: number) => join(dirs[index], 'mods', 'a.jar')
const inode = async (index: number) => (await stat(jarPath(index), { bigint: true })).ino

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'jars-'))
  dirs = ['app', 'prism', 'other'].map((name) => join(root, name))
  for (const dir of dirs) await mkdir(join(dir, 'mods'), { recursive: true })
})

afterEach(() => rm(root, { recursive: true, force: true }))

it('keeps one file for identical jars and leaves a different one alone', async () => {
  for (const [index, content] of ['abc', 'abc', 'zzz'].entries()) await writeFile(jarPath(index), content)
  await shareJarStorage([jar('abc')], dirs)
  expect(await inode(1)).toBe(await inode(0))
  expect(await inode(2)).not.toBe(await inode(0))
  expect(await readFile(jarPath(2), 'utf8')).toBe('zzz')
  expect(await readdir(join(dirs[1], 'mods'))).toEqual(['a.jar'])
})

it('clears what a power cut left halfway and finishes the join', async () => {
  for (const index of [0, 1]) await writeFile(jarPath(index), 'abc')
  await writeFile(jarPath(1) + '.glub-link', 'ab')
  await shareJarStorage([jar('abc')], dirs.slice(0, 2))
  expect(await inode(1)).toBe(await inode(0))
  expect(await readdir(join(dirs[1], 'mods'))).toEqual(['a.jar'])
})

it('joins nothing when the first copy is not the published file', async () => {
  for (const [index, content] of ['abd', 'abc'].entries()) await writeFile(jarPath(index), content)
  await shareJarStorage([jar('abc')], dirs.slice(0, 2))
  expect(await inode(1)).not.toBe(await inode(0))
  expect(await readFile(jarPath(1), 'utf8')).toBe('abc')
})

it('does nothing without folders or without the jar', async () => {
  await shareJarStorage([jar('abc')], [])
  await writeFile(jarPath(1), 'abc')
  await shareJarStorage([jar('abc')], dirs)
  expect(await readdir(join(dirs[0], 'mods'))).toEqual([])
  expect(await readFile(jarPath(1), 'utf8')).toBe('abc')
})

it('a copy over a leftover partial name never writes into the shared jar', async () => {
  for (const index of [0, 1]) await writeFile(jarPath(index), 'abc')
  await shareJarStorage([jar('abc')], dirs.slice(0, 2))
  // A second name left where copies write, as a power cut or an older version may leave.
  await link(jarPath(0), jarPath(1) + '.partial')
  await writeFile(join(root, 'new.jar'), 'new')
  await copyFileAtomic(join(root, 'new.jar'), jarPath(1))
  expect(await readFile(jarPath(0), 'utf8')).toBe('abc')
  expect(await readFile(jarPath(1), 'utf8')).toBe('new')
})

it('leaves a redirected mods folder independent', async () => {
  for (const index of [0, 2]) await writeFile(jarPath(index), 'abc')
  const mods = join(dirs[1], 'mods')
  await rm(mods, { recursive: true })
  await symlink(join(dirs[2], 'mods'), mods, 'junction')
  await shareJarStorage([jar('abc')], dirs.slice(0, 2))
  expect(await inode(2)).not.toBe(await inode(0))
})

it('keeps independent copies if the game opens during comparison', async () => {
  for (const index of [0, 1]) await writeFile(jarPath(index), 'abc')
  let checks = 0
  await shareJarStorage([jar('abc')], dirs, async () => ++checks > 1)
  expect(await inode(1)).not.toBe(await inode(0))
  expect(await readdir(join(dirs[1], 'mods'))).toEqual(['a.jar'])
})
