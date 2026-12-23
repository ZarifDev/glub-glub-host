import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { isWholeZip } from './zip-entry'

it('tells a zip cut short from a whole one', async () => {
  const root = await mkdtemp(join(tmpdir(), 'zip-'))
  const path = join(root, 'server.jar')
  const endRecord = Buffer.alloc(22)
  endRecord.writeUInt32LE(0x06054b50)
  try {
    expect(await isWholeZip(path)).toBe(false)
    await writeFile(path, 'PK cut short')
    expect(await isWholeZip(path)).toBe(false)
    await writeFile(path, endRecord)
    expect(await isWholeZip(path)).toBe(true)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
