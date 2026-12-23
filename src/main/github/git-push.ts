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

async function* encodePush(updates: BranchUpdate[], objects: AsyncIterable<PackObject>, count: number): AsyncGenerator<Buffer> {
  yield Buffer.concat([
    ...updates.map(({ branch, from, to }, index) => encodeLine(`${from ?? NO_COMMIT} ${to ?? NO_COMMIT} refs/heads/${branch}${index === 0 ? `\0 ${CAPABILITIES}` : ''}`)),
    FLUSH
  ])
  yield* writePack(objects, count)
}

/** Git's own way in: the files and the branches they belong to in one request, with nothing visible until the end. */
export async function pushPack(client: GitHubClient, updates: BranchUpdate[], objects: AsyncIterable<PackObject>, count: number, signal: AbortSignal): Promise<void> {
  const answer = decodeLines(await client.requestGit('git-receive-pack', encodePush(updates, objects, count), signal))
  const refusal = answer.find((line) => !ACCEPTED_LINE.test(line))
  if (answer.length !== updates.length + 1 || refusal !== undefined) throw new Error(refusedMessage(refusal ?? answer.join(', ')))
}
