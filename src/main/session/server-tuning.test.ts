import { expect, it, vi } from 'vitest'
import { DEFAULT_SERVER_OPTIONS } from '../../shared/initial-states'
import { tuneDedicatedServer, tuningCommands } from './server-tuning'

const RUNTIME = { javaExecutable: 'C:\\java\\bin\\java.exe', launchArgs: [] }

it('loads the agent into a dedicated server only for what the group turned on', async () => {
  const steps: string[] = []
  let exit = () => {}
  const server = { diagnosticPid: 7, exited: new Promise<void>((resolve) => (exit = resolve)) }
  const startAgent = vi.fn(async () => ({
    send: (line: string) => void steps.push(line),
    attach: async (pid: number, java: string, dir: string) => void steps.push(`${pid} ${java} ${dir}`),
    attachOpenGames: async () => undefined,
    connectedGames: () => new Set<string>(),
    close: () => void steps.push('close')
  }))
  const tuning = { server, runtime: RUNTIME, serverDir: 'C:\\servidor', readGameNames: async () => 'names', startAgent }

  await tuneDedicatedServer({ ...tuning, commands: tuningCommands(DEFAULT_SERVER_OPTIONS) })
  expect(startAgent).not.toHaveBeenCalled()

  const options = { ...DEFAULT_SERVER_OPTIONS, isLanSimulationAdaptive: true, isLanTerrainPrefetchEnabled: true }
  await tuneDedicatedServer({ ...tuning, commands: tuningCommands(options) })
  expect(steps).toEqual([`7 ${RUNTIME.javaExecutable} C:\\servidor`, 'watch-load', 'adaptive-simulation 4', 'prefetch-terrain'])
  exit()
  await vi.waitFor(() => expect(steps.at(-1)).toBe('close'))
})
