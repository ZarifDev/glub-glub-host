import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'

export async function testChunkRecording(output, classes) {
  const seconds = 2
  const bin = join(output, 'lan-attacher', 'bin')
  const java = join(bin, 'java')
  const reader = join(output, 'lan-attacher', 'report')
  const dir = mkdtempSync(resolve(output, 'teste JFR '))
  const recording = join(dir, 'chunks.jfr')
  const report = join(dir, 'resumo.txt')
  const target = spawn(java, ['-cp', classes, 'ChunkReportTest'], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] })
  const finished = once(target, 'exit')
  const command = (...args) => execFileSync(join(bin, 'jcmd'), [String(target.pid), ...args], { encoding: 'utf8', windowsHide: true, timeout: 20000 })
  try {
    await Promise.race([once(target.stdout, 'data'), finished.then(() => { throw Error('JVM de teste indisponível') })])
    assert.match(command('JFR.check'), /^No available recordings\.?\s*$/m)
    const pathArg = path => '"' + resolve(path).replaceAll('\\', '/') + '"'
    assert.match(command('JFR.start', 'name=GlubChunks', 'duration=' + seconds + 's', 'maxsize=64m', 'dumponexit=false', 'settings=' + pathArg(join(reader, 'chunks.jfc')), 'filename=' + pathArg(recording)), /Started recording/)
    target.stdin.write('x')
    await delay((seconds + 1) * 1000)
    execFileSync(java, ['-Xmx128m', '-XX:ActiveProcessorCount=2', '-cp', reader, 'ChunkReport', recording, report, String(seconds)], { windowsHide: true })
    const summary = readFileSync(report, 'utf8')
    assert.match(summary, /test noise \| 1 \|/)
    assert.match(summary, /test surface \| 1 \|/)
    assert.ok(summary.includes('FULL test | 3 | 1.50 |'))
    assert.ok(summary.includes('FULL other | 1 | 0.50 |'))
    assert.ok(summary.includes('FULL total | 4 | 2.00 |'))
    assert.ok(summary.includes('NOISE test | 1 | 0.50 |'))
    assert.match(summary, /Server thread jdk\.JavaMonitorWait .*ChunkReportTest\.main/)
    assert.match(summary, /Z \| 12\.00 \|/)
    assert.match(summary, /tick do servidor .*12\.000/)
  } finally {
    target.stdin.end()
    await finished
    rmSync(dir, { recursive: true, force: true })
  }
}
