import { describe, expect, it } from 'vitest'
import { findClientOnlyCulprits } from './server-crash'

const section = (id: string, jar: string, failure: string): string =>
  `-- MOD ${id} --\nDetails:\n\tMod File: /C:/servers/ana/mundo/mods/${jar}\n\tFailure message: ${failure}\n`

describe('findClientOnlyCulprits', () => {
  it('names only the mods that tried to draw on a server', () => {
    const report = [
      '---- Minecraft Crash Report ----\n-- Head --\nThread: main\n',
      section('shiny', 'shiny-1.0.jar', 'java.lang.RuntimeException: Attempted to load class a/b for invalid dist DEDICATED_SERVER'),
      section('fishing', 'fishing-3.1.jar', 'Mod fishing requires tooltips 0 or above')
    ].join('')
    expect(findClientOnlyCulprits(report)).toEqual(['shiny-1.0.jar'])
  })
})
