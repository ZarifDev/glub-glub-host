import type { RuntimePaths, ServerOptions } from '../../shared/contract'
import { MIN_CHUNK_DISTANCE } from '../../shared/initial-states'
import type { StartLanAgent } from './lan/lan-agent'
import type { HostedServer } from './minecraft/hosted-server'

/** What the group turned on, as the agent takes it, whoever serves the world. */
export const tuningCommands = (options?: ServerOptions): string[] => [
  ...(options?.isLanSimulationAdaptive ? [`adaptive-simulation ${MIN_CHUNK_DISTANCE}`] : []),
  ...(options?.isLanTerrainPrefetchEnabled ? ['prefetch-terrain'] : [])
]

interface DedicatedTuning {
  server: Pick<HostedServer, 'diagnosticPid' | 'exited'>
  runtime: RuntimePaths
  serverDir: string
  commands: string[]
  readGameNames(): Promise<string | undefined>
  startAgent: StartLanAgent
}

/** In LAN the agent is already in the game; a dedicated server only takes it when there is something to tune. */
export async function tuneDedicatedServer({ server, runtime, serverDir, commands, readGameNames, startAgent }: DedicatedTuning): Promise<void> {
  const pid = server.diagnosticPid
  if (!pid || commands.length === 0) return
  const gameNames = await readGameNames()
  if (!gameNames) return console.warn('Ajustes de desempenho indisponíveis nesta versão')
  const agent = await startAgent(`${gameNames}\ndedicated`, () => undefined)
  void server.exited.then(() => agent.close())
  await agent.attach(pid, runtime.javaExecutable, serverDir)
  for (const command of ['watch-load', ...commands]) agent.send(command)
}
