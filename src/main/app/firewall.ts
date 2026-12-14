import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { HOST_BRIDGE_PORT } from '../bridge/bridge'
import { GROUP_BEACON_PORT } from '../lan/group-beacon'
import { MINECRAFT_PORT } from '../session/minecraft/server-files'

const execFileAsync = promisify(execFile)

const SERVER_RULE_NAME = 'Glub Glub Host - Minecraft'
const BRIDGE_RULE_NAME = 'Glub Glub Host - Ponte'
const BEACON_RULE_NAME = 'Glub Glub Host - Grupos'

export interface FirewallDeps {
  hasRules(): Promise<boolean>
  markRules(): Promise<void>
}

const ruleCommands = (name: string, protocol: 'TCP' | 'UDP', port: number): string[] => [
  `netsh advfirewall firewall delete rule name="${name}"`,
  `netsh advfirewall firewall add rule name="${name}" dir=in action=allow protocol=${protocol} localport=${port}`
]

/** One UAC prompt runs every netsh command; its exit code is the last rule's. */
function buildElevatedScript(): string {
  const commands = [
    ...ruleCommands(SERVER_RULE_NAME, 'TCP', MINECRAFT_PORT),
    ...ruleCommands(BRIDGE_RULE_NAME, 'TCP', HOST_BRIDGE_PORT),
    ...ruleCommands(BEACON_RULE_NAME, 'UDP', GROUP_BEACON_PORT)
  ]
  return [
    `$process = Start-Process -FilePath cmd.exe -ArgumentList '/c ${commands.join(' & ')}'`,
    '-Verb RunAs -WindowStyle Hidden -Wait -PassThru -ErrorAction Stop;',
    'exit $process.ExitCode'
  ].join(' ')
}

/** Asked once; a declined UAC prompt only means friends may be blocked by the firewall, so hosting goes on. */
export async function ensureFirewallRules(deps: FirewallDeps): Promise<void> {
  if (await deps.hasRules()) return
  try {
    await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', buildElevatedScript()], { windowsHide: true })
    await deps.markRules()
  } catch (error) {
    console.warn('Regras do firewall não criadas', error)
  }
}
