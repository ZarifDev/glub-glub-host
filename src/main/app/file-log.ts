import { app } from 'electron'
import { createWriteStream, existsSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { format } from 'node:util'

const LOG_FILE = 'main.log'
const PREVIOUS_LOG_FILE = 'main.old.log'
const MAX_LOG_BYTES = 5 * 1024 * 1024
const LOGGED_LEVELS = ['log', 'warn', 'error'] as const

export const getLogsDir = (): string => app.getPath('logs')

/** Keeps what the console prints in a file the user can send, rolling it over at startup when it grows too big. */
export function writeConsoleToFile(): void {
  const dir = getLogsDir()
  mkdirSync(dir, { recursive: true })
  const path = join(dir, LOG_FILE)
  if (existsSync(path) && statSync(path).size > MAX_LOG_BYTES) renameSync(path, join(dir, PREVIOUS_LOG_FILE))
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
