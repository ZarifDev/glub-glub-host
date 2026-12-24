import { decodeLines, encodeLine, FLUSH } from '../git-pack/pkt-line'
import { writePack, type PackObject } from '../git-pack/pack-writer'
import type { GitHubClient } from './client'

const NO_COMMIT = '0'.repeat(40)
// Either every branch moves or none does.
const CAPABILITIES = 'report-status atomic object-format=sha1 agent=glub-glub-host'
const ACCEPTED_LINE = /^(unpack )?ok\b/
const refusedMessage = (answer: string): string => `O GitHub recusou o envio: ${answer}`

export interface BranchUpdate {
  branch: string
  /** Undefined creates the branch; it only moves if it is still here. */
  from: string | undefined
  /** Undefined deletes it. */
  to: string | undefined
}

/** An object told by its sha before it is read. */
export interface PackEntry {
  sha: string
  read: () => PackObject | Promise<PackObject>
  onSent?: () => void
}

// GitHub refuses a pack with the same object twice, and a world has many equal files and folders.
async function* readOnce(entries: PackEntry[]): AsyncGenerator<PackObject> {
  const sent = new Set<string>()
  for (const { sha, read, onSent } of entries) {
    if (!sent.has(sha)) yield await read()
    sent.add(sha)
    onSent?.()
  }
}

async function* encodePush(updates: BranchUpdate[], entries: PackEntry[]): AsyncGenerator<Buffer> {
  yield Buffer.concat([
    ...updates.map(({ branch, from, to }, index) => encodeLine(`${from ?? NO_COMMIT} ${to ?? NO_COMMIT} refs/heads/${branch}${index === 0 ? `\0 ${CAPABILITIES}` : ''}`)),
    FLUSH
  ])
  yield* writePack(readOnce(entries), new Set(entries.map(({ sha }) => sha)).size)
}

/** Git's own way in: the files and the branches they belong to in one request, with nothing visible until the end. */
export async function pushPack(client: GitHubClient, updates: BranchUpdate[], entries: PackEntry[], signal: AbortSignal): Promise<void> {
  const answer = decodeLines(await client.requestGit('git-receive-pack', encodePush(updates, entries), signal))
  const refusal = answer.find((line) => !ACCEPTED_LINE.test(line))
  if (answer.length !== updates.length + 1 || refusal !== undefined) throw new Error(refusedMessage(refusal ?? answer.join(', ')))
}
