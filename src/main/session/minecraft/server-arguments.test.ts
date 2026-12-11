import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { serverArguments } from './server-arguments'

describe('serverArguments', () => {
  it('runs the world in place inside the saves folder', () => {
    const savesDir = join('C:', 'Users', 'ana', 'AppData', 'Roaming', '.minecraft', 'saves')
    const args = serverArguments({
      runtime: { javaExecutable: 'java.exe', launchArgs: ['-jar', 'server.jar'] },
      memoryMb: 2048,
      serverDir: join('C:', 'servidor'),
      worldDir: join(savesDir, 'amigos')
    })
    expect(args).toEqual(['-Xmx2048M', '-jar', 'server.jar', '--nogui', '--universe', savesDir, '--world', 'amigos'])
  })
})
