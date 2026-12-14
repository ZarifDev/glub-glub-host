/**
 * A second way to the host's bridge through Pinggy, which has a server in Brazil and needs no account. It runs
 * on the SSH client that comes with Windows, hidden; the free tunnel ends every hour and is opened again.
 */
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { pathExists } from '../storage/stored-file'

const SERVER = 'a.pinggy.io'
const SERVER_PORT = 443
// Learned on the first connection; a server that shows another identity is refused.
const SERVER_IDENTITY = '[a.pinggy.io]:443 ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAACAQDF0YJigZJU62vn4rsKGRjIRTtMe/suc3d4YDe0iIvFzLMuaN78oxhWn9Uqefe1gN++dYVssspsgsvTXTTBcxxo3WoFeNr1z/+osJ45+Yxoa0pbaJdAwbr8CqjDa96r9/AhAXHoKncAByEOSiXfdWCXf84YC+Hu48/gZOqSZ3VqPz+nNGFByJcqYJ+jSELSqCNWVLWFxx7vH270Kymw2XkdOW47zzDNO7X4uByxHfaZMgI6phoaNglGizM0VNMQPL5GbspVGejFQE85QJbX3oF8vuCYnM+OMkwopHG+muh6Tro8+fm6G/fcmu34YJNbU3oaTdW1YPqvcKFX1AuIY9CA5lLZR9A1rOJ+fd4JEYaoTxwUN2ZPcrf7JEnvHmcV9hmupTSllJzLk4smDpl5PSknDm68/h/z/ZmaDlunGsHnn397fwCwS7sO9Q1yIuZ+Bri0td7+N2EK1mvM/qsnrSauOymcmqYVy6TLiejHdoVl8+lKqatkTxyFf/3MP8ylCKSoP0SJZratcU1n+0EciG+IjEzdPZ/1tuJZhBWqOUbYfUl+WgovH+J+AQKtoNzPP+fLtLNcmLEhx99N2y5l7A8IOlyy41Minq4N7V5X8Q7QHhEoocatNNn5JRYe/25P9aQelF0ItMD0PEmf8rIHWMqbwnwQ8pVVdDhE6mwhDskBIw=='
// Outside the server folder, which is synced to the group.
const FILES_FOLDER = join(tmpdir(), 'glub-glub-tunnel')
const KNOWN_HOSTS_FILE = 'known-hosts'
// A key of the app's own: without one the Windows client waits for a password nobody can type.
const KEY_FILE = 'key'
const ASSIGNED_PATTERN = /tcp:\/\/([a-z0-9.-]+):(\d+)/i
const REOPEN_MS = 2_000
// The free tunnel ends after an hour: the next one opens before that, so there is never a gap.
const RENEW_MS = 50 * 60_000
const MAX_REOPEN_MS = 5 * 60_000
// A client that got no address by now is stuck and is started over.
const ADDRESS_TIMEOUT_MS = 30_000

export interface PublicAddress {
  host: string
  port: number
}

export interface TunnelLaunch {
  localPort: number
  onAddress(address: PublicAddress): void
}

const sshTool = (name: string): string => join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'OpenSSH', name)

async function writeSshFiles(): Promise<{ knownHosts: string; key: string }> {
  await mkdir(FILES_FOLDER, { recursive: true })
  const knownHosts = join(FILES_FOLDER, KNOWN_HOSTS_FILE)
  const key = join(FILES_FOLDER, KEY_FILE)
  await writeFile(knownHosts, `${SERVER_IDENTITY}\n`)
  if (!(await pathExists(key))) {
    await promisify(execFile)(sshTool('ssh-keygen.exe'), ['-q', '-t', 'ed25519', '-N', '', '-C', 'glub', '-f', key], { windowsHide: true })
  }
  return { knownHosts, key }
}

/** Nothing of this PC's SSH setup is read or offered, and the server may only reach the one local port. */
function sshArguments(localPort: number, { knownHosts, key }: { knownHosts: string; key: string }): string[] {
  const options = [
    'StrictHostKeyChecking=yes',
    // Quoted because SSH takes a space as the start of another file, and user folders may have one.
    `UserKnownHostsFile="${knownHosts.replaceAll('\\', '/')}"`,
    'GlobalKnownHostsFile=none',
    'IdentitiesOnly=yes',
    'PasswordAuthentication=no',
    'ForwardAgent=no',
    'ExitOnForwardFailure=yes',
    // A dead connection is noticed in about 15 s.
    'ServerAliveInterval=5'
  ]
  return ['-F', 'none', ...options.flatMap((option) => ['-o', option]), '-i', key, '-a', '-x', '-T', '-p', String(SERVER_PORT), `-R0:127.0.0.1:${localPort}`, `tcp@${SERVER}`]
}

/** Keeps a tunnel open until closed, repairing what it can: a stuck client, a damaged key, no network. */
export function openPublicTunnel({ localPort, onAddress }: TunnelLaunch): { close(): void } {
  const clients = new Set<ChildProcess>()
  let newest: ChildProcess | undefined
  let isClosed = false
  let nextOpening: NodeJS.Timeout | undefined
  let reopenMs = REOPEN_MS

  const openIn = (ms: number): void => {
    clearTimeout(nextOpening)
    if (!isClosed) nextOpening = setTimeout(start, ms)
  }
  const openAfterFailure = (): void => {
    openIn(reopenMs)
    reopenMs = Math.min(reopenMs * 2, MAX_REOPEN_MS)
  }

  const open = async (): Promise<void> => {
    const files = await writeSshFiles()
    if (isClosed) return
    const ssh = spawn(sshTool('ssh.exe'), sshArguments(localPort, files), { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    clients.add(ssh)
    newest = ssh
    let output = ''
    let isAnnounced = false
    const stuck = setTimeout(() => ssh.kill(), ADDRESS_TIMEOUT_MS)
    const read = (chunk: Buffer): void => {
      if (isAnnounced) return
      output += chunk
      const assigned = ASSIGNED_PATTERN.exec(output)
      if (!assigned) return
      isAnnounced = true
      clearTimeout(stuck)
      reopenMs = REOPEN_MS
      openIn(RENEW_MS)
      onAddress({ host: assigned[1], port: Number(assigned[2]) })
    }
    ssh.stdout.on('data', read)
    ssh.stderr.on('data', read)
    ssh.on('error', (error) => console.warn('Túnel não aberto', error))
    ssh.on('close', () => {
      clearTimeout(stuck)
      clients.delete(ssh)
      // An older one ending after its successor opened is expected.
      if (isClosed || ssh !== newest) return
      if (isAnnounced) return openAfterFailure()
      console.warn('Túnel recusado', output.slice(-300))
      // A key that was never accepted may be damaged; it is made again.
      void rm(files.key, { force: true }).finally(openAfterFailure)
    })
  }
  const start = (): void =>
    void open().catch((error: unknown) => {
      console.warn('Túnel não aberto', error)
      openAfterFailure()
    })

  start()
  return {
    close: () => {
      isClosed = true
      clearTimeout(nextOpening)
      clients.forEach((client) => client.kill())
    }
  }
}
