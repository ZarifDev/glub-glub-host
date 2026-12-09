import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { GROUP_BEACON_PORT } from '../lan/group-beacon'
import { MINECRAFT_PORT } from '../session/minecraft/server-files'

const execFileAsync = promisify(execFile)

const SERVER_RULE_NAME = 'Glub Glub Host - Minecraft'
const BEACON_RULE_NAME = 'Glub Glub Host - Grupos'
const NETWORK_RULE_NAME = 'Glub Glub Host - Rede'
/** Raised when the rule set changes, so PCs that allowed the previous set are asked once more. */
const FIREWALL_RULES_VERSION = 2

export interface FirewallDeps {
  rulesVersion(): Promise<number | undefined>
  markRules(version: number): Promise<void>
  /** easytier-core: a program rule lets peers reach it directly on any port and keeps Windows from asking on its first listen. */
  networkCorePath: string
}

const replaceRule = (name: string, rule: string): string[] => [
  `netsh advfirewall firewall delete rule name="${name}"`,
  `netsh advfirewall firewall add rule name="${name}" dir=in action=allow ${rule}`
]

const quoteForPowerShell = (text: string): string => text.replaceAll("'", "''")

/** One UAC prompt runs every netsh command; its exit code is the last rule's. */
function buildElevatedScript(networkCorePath: string): string {
  const commands = [
    ...replaceRule(SERVER_RULE_NAME, `protocol=TCP localport=${MINECRAFT_PORT}`),
    ...replaceRule(BEACON_RULE_NAME, `protocol=UDP localport=${GROUP_BEACON_PORT}`),
    ...replaceRule(NETWORK_RULE_NAME, `program="${networkCorePath}" enable=yes`)
  ]
  return [
    `$process = Start-Process -FilePath cmd.exe -ArgumentList '/c ${quoteForPowerShell(commands.join(' & '))}'`,
    '-Verb RunAs -WindowStyle Hidden -Wait -PassThru -ErrorAction Stop;',
    'exit $process.ExitCode'
  ].join(' ')
}

/** Asked once per rule set; a declined UAC prompt only means friends may be blocked by the firewall, so the app goes on. */
export async function ensureFirewallRules(deps: FirewallDeps): Promise<void> {
  if ((await deps.rulesVersion()) === FIREWALL_RULES_VERSION) return
  try {
    const script = buildElevatedScript(deps.networkCorePath)
    await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true })
    await deps.markRules(FIREWALL_RULES_VERSION)
  } catch (error) {
    console.warn('Regras do firewall não criadas', error)
  }
}
