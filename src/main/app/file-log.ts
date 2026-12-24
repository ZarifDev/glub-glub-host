import { app } from 'electron'
import { createWriteStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { format } from 'node:util'

const LOG_FILE = 'main.log'
const MAX_LOG_BYTES = 5 * 1024 * 1024
const KEPT_LOG_BYTES = 1024 * 1024
const LOGGED_LEVELS = ['log', 'warn', 'error'] as const

export const getLogsDir = (): string => app.getPath('logs')

/** Keeps what the console prints in a file the user can send, cut to its end at startup when it grows too big. */
export function writeConsoleToFile(): void {
  const dir = getLogsDir()
  mkdirSync(dir, { recursive: true })
  const path = join(dir, LOG_FILE)
  if (existsSync(path) && statSync(path).size > MAX_LOG_BYTES) writeFileSync(path, readFileSync(path).subarray(-KEPT_LOG_BYTES))
  const stream = createWriteStream(path, { flags: 'a' })
  stream.on('error', (error) => process.stderr.write(`Log em arquivo parou: ${error.message}\n`))
  for (const level of LOGGED_LEVELS) {
    const original = console[level].bind(console)
    console[level] = (...args: unknown[]) => {
      original(...args)
      stream.write(`${new Date().toISOString()} ${level} ${format(...args)}\n`)
    }
  }
}
