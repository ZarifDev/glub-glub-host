import type { KnownServerState, WorldRepo } from '../../shared/contract'
import { SerialQueue } from '../storage/serial-queue'
import { readOwnJson, writeJsonAtomic } from '../storage/stored-file'

const groupKey = ({ owner, name }: WorldRepo): string => `${owner}/${name}`.toLowerCase()

export class ServerAvailabilityStore {
  private readonly queue = new SerialQueue()

  constructor(private readonly path: string) {}

  read(repo: WorldRepo): Promise<KnownServerState | undefined> {
    return this.queue.run(async () => {
      const saved = await readOwnJson<Record<string, KnownServerState | KnownServerState['availability']>>(this.path)
      const state = saved?.[groupKey(repo)]
      if (state === 'open' || state === 'closed') return { availability: state }
      if (state?.availability === 'open' || state?.availability === 'closed') return state
      return undefined
    })
  }

  save(repo: WorldRepo, state: KnownServerState): Promise<void> {
    return this.queue.run(async () => {
      const saved = await readOwnJson<Record<string, unknown>>(this.path)
      const key = groupKey(repo)
      await writeJsonAtomic(this.path, { ...saved, [key]: state })
    })
  }
}
