import { afterEach, describe, expect, it, vi } from 'vitest'
import { ChunkDiagnostics } from './chunk-diagnostics'

const execute = vi.hoisted(() => vi.fn())
const publish = vi.hoisted(() => vi.fn())
const inspect = vi.hoisted(() => vi.fn())
vi.mock('node:child_process', () => ({ execFile: execute }))
vi.mock('node:timers/promises', () => ({ setTimeout: async () => undefined }))
vi.mock('node:fs/promises', () => ({
  appendFile: vi.fn(),
  mkdir: vi.fn(),
  mkdtemp: async () => 'JFR-test',
  rmdir: vi.fn(),
  rename: publish,
  lstat: inspect
}))

const tools = { bin: 'bin', reader: 'meu app/report', logs: 'logs', publishRecording: vi.fn() }

function respond(stdout: string) {
  execute.mockImplementationOnce((_file, _args, _options, done) => done(null, { stdout }))
}

describe('local chunk diagnostics', () => {
  afterEach(() => vi.resetAllMocks())

  it.each([undefined, 0, -1, 1.5])('never addresses an invalid JVM (%s)', async (pid) => {
    await expect(new ChunkDiagnostics(tools).record(() => pid)).rejects.toThrow()
    expect(execute).not.toHaveBeenCalled()
  })

  it.each(['Recording 1: name=player', 'Unknown diagnostic command'])('leaves other recordings and unsupported runtimes alone', async (answer) => {
    respond(answer)
    await expect(new ChunkDiagnostics(tools).record(() => 123)).rejects.toThrow()
    expect(execute).toHaveBeenCalledTimes(1)
    expect(execute.mock.calls[0][1]).toEqual(['123', 'JFR.check'])
  })

  it('rechecks the host before recording', async () => {
    respond('No available recordings.')
    const pid = vi.fn().mockReturnValueOnce(123).mockReturnValueOnce(123).mockReturnValue(456)
    await expect(new ChunkDiagnostics(tools).record(pid)).rejects.toThrow()
    expect(execute).toHaveBeenCalledTimes(1)
  })

  it('refuses to read an unfinished capture', async () => {
    respond('No available recordings.')
    respond('Started recording 1.')
    inspect.mockImplementation(async () => ({ isFile: () => true, size: inspect.mock.calls.length }))
    await expect(new ChunkDiagnostics(tools).record(() => 123)).rejects.toThrow()
    expect(execute).toHaveBeenCalledTimes(2)
    expect(publish).not.toHaveBeenCalled()
  })

  it('keeps a failed summary out of the final path', async () => {
    respond('No available recordings.')
    respond('Started recording 1.')
    inspect.mockResolvedValue({ isFile: () => true, size: 100 })
    execute.mockImplementationOnce((_file, _args, _options, done) => done(new Error('reader failed')))
    await expect(new ChunkDiagnostics(tools).record(() => 123)).rejects.toThrow('sem resumo')
    expect(publish).not.toHaveBeenCalled()
  })

  it('allows one bounded recording and reads the file with a separate process', async () => {
    const diagnostics = new ChunkDiagnostics(tools)
    respond('No available recordings.')
    respond('Started recording 1.')
    respond('')
    inspect.mockResolvedValueOnce({ isFile: () => true, size: 10 }).mockResolvedValue({ isFile: () => true, size: 100 })
    const capture = diagnostics.record(() => 123)
    await expect(diagnostics.record(() => 123)).rejects.toThrow()
    await expect(capture).resolves.toBe('JFR-test')
    expect(execute).toHaveBeenCalledTimes(3)
    expect(inspect).toHaveBeenCalledTimes(3)
    expect(publish).toHaveBeenCalledWith(expect.stringContaining('resumo.txt.partial'), expect.stringMatching(/resumo\.txt$/))
    expect(execute.mock.calls[1][1]).toEqual(expect.arrayContaining(['123', 'JFR.start', 'duration=60s', 'maxsize=64m', 'dumponexit=false']))
    expect(execute.mock.calls[2][1]).toContain('ChunkReport')
    expect(execute.mock.calls[2][1].at(-1)).toBe('60')
  })
})
