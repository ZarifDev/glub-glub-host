import { useEffect, useMemo, useSyncExternalStore } from 'react'
import type { GroupInfo, WorldRepo } from '../../../shared/contract'
import { hostApi } from '../app/glub-glub-host'

class CachedGroupInfo {
  private info?: GroupInfo
  private loading?: Promise<void>
  private readonly listeners = new Set<() => void>()

  constructor(private readonly repo: WorldRepo) {}

  read = (): GroupInfo | undefined => this.info

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  refresh(): void {
    if (this.loading) return
    const previous = this.info
    this.loading = hostApi.getGroupInfo(this.repo).then((info) => {
      if (previous === this.info) this.publish(info)
    }).catch((error: unknown) => console.warn('Configuração do grupo não lida', error))
      .finally(() => {
        this.loading = undefined
      })
  }

  update = (change: Partial<GroupInfo>): void => {
    if (this.info) this.publish({ ...this.info, ...change })
  }

  private publish(info: GroupInfo): void {
    this.info = info
    for (const listener of this.listeners) listener()
  }
}

const groups = new Map<string, CachedGroupInfo>()

export interface GroupInfoState {
  /** Undefined only until the first read. */
  info?: GroupInfo
  update: (change: Partial<GroupInfo>) => void
}

/** Read once by the main screen and handed down, so the screens it opens are born filled in. */
export function useGroupInfo({ owner, name }: WorldRepo, accountLogin: string, refreshVersion = 0): GroupInfoState {
  const group = useMemo(() => {
    const key = `${accountLogin}/${owner}/${name}`.toLowerCase()
    const cached = groups.get(key)
    if (cached) return cached
    const entry = new CachedGroupInfo({ owner, name })
    groups.set(key, entry)
    return entry
  }, [owner, name, accountLogin])

  const info = useSyncExternalStore(group.subscribe, group.read)
  useEffect(() => group.refresh(), [group, refreshVersion])
  return { info, update: group.update }
}
