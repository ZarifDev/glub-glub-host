import { encodeSize, encodeCopy, MAX_COPY_BYTES, pushInsert, type SectorRun } from './sector-delta'

/**
 * How to turn one version of a file into the next, for whoever has the first: a list of runs, each either copied from
 * the old version or taken in order from the new bytes at the end.
 */
const SIGNATURE = Buffer.from('GGP1')
const COUNT_BYTES = 4
const RUN_BYTES = 9
const COPIED = 1
const BROUGHT = 0
const MALFORMED_MESSAGE = 'Remendo do mundo ilegível'

export interface WorldPatch {
  content: Buffer
  /** The same patch as a git delta over the new version, made of copies: sent like this it weighs next to nothing. */
  deltaOverTarget: Buffer
}

function encodeRuns(runs: SectorRun[]): Buffer {
  const header = Buffer.alloc(SIGNATURE.length + COUNT_BYTES + runs.length * RUN_BYTES)
  SIGNATURE.copy(header)
  header.writeUInt32BE(runs.length, SIGNATURE.length)
  runs.forEach(({ copiedFrom, length }, index) => {
    const at = SIGNATURE.length + COUNT_BYTES + index * RUN_BYTES
    header.writeUInt8(copiedFrom === undefined ? BROUGHT : COPIED, at)
    header.writeUInt32BE(copiedFrom ?? 0, at + 1)
    header.writeUInt32BE(length, at + 5)
  })
  return header
}

export function encodePatch(target: Buffer, runs: SectorRun[]): WorldPatch {
  const header = encodeRuns(runs)
  const brought = runs.filter(({ copiedFrom }) => copiedFrom === undefined)
  const content = Buffer.concat([header, ...brought.map(({ start, length }) => target.subarray(start, start + length))])
  const delta = [encodeSize(target.length), encodeSize(content.length)]
  pushInsert(delta, header)
  for (const { start, length } of brought) {
    for (let done = 0; done < length; done += MAX_COPY_BYTES) delta.push(encodeCopy(start + done, Math.min(length - done, MAX_COPY_BYTES)))
  }
  return { content, deltaOverTarget: Buffer.concat(delta) }
}

/** Written by another member's app, so whoever calls still checks the result against the version it should be. */
export function applyPatch(base: Buffer, patch: Buffer): Buffer {
  const runsAt = SIGNATURE.length + COUNT_BYTES
  if (patch.length < runsAt || !patch.subarray(0, SIGNATURE.length).equals(SIGNATURE)) throw new Error(MALFORMED_MESSAGE)
  const count = patch.readUInt32BE(SIGNATURE.length)
  let broughtAt = runsAt + count * RUN_BYTES
  if (broughtAt > patch.length) throw new Error(MALFORMED_MESSAGE)
  const parts: Buffer[] = []
  for (let index = 0; index < count; index++) {
    const at = runsAt + index * RUN_BYTES
    const isCopied = patch.readUInt8(at) === COPIED
    const start = isCopied ? patch.readUInt32BE(at + 1) : broughtAt
    const end = start + patch.readUInt32BE(at + 5)
    const source = isCopied ? base : patch
    if (end > source.length) throw new Error(MALFORMED_MESSAGE)
    parts.push(source.subarray(start, end))
    if (!isCopied) broughtAt = end
  }
  return Buffer.concat(parts)
}
