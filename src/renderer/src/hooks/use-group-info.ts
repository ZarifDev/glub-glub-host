import { useEffect, useMemo, useSyncExternalStore } from 'react'
import type { GroupInfo, WorldRepo } from '../../../shared/contract'
import { isSameRepo } from '../../../shared/world-repo'
import { describeError, hostApi } from '../app/glub-glub-host'
import { OptimisticValue } from './optimistic-value'

export class CachedGroupInfo {
  private readonly info = new OptimisticValue<GroupInfo>(() => this.notify())
  private errorMessage?: string
  private loading?: Promise<void>
  private isOutdated = false
  private readonly listeners = new Set<() => void>()

  constructor(readonly repo: WorldRepo) {}

  read = (): GroupInfo | undefined => this.info.read()

  /** Only while nothing was ever read: after that the last answer stays on screen. */
  readError = (): string | undefined => (this.read() ? undefined : this.errorMessage)

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  refresh = (): void => {
    if (this.loading) return
    const previous = this.info.readConfirmed()
    this.loading = hostApi.getGroupInfo(this.repo).then((info) => {
      if (previous === this.info.readConfirmed()) this.info.confirm(info)
    }).catch((error: unknown) => {
      console.warn('Configuração do servidor não lida', error)
      this.errorMessage = describeError(error)
      this.notify()
    }).finally(() => {
      this.loading = undefined
      if (!this.isOutdated) return
      this.isOutdated = false
      this.refresh()
    })
  }

  /** A read already on its way may have left before the change, so another one follows it. */
  invalidate(): void {
    this.isOutdated = this.loading !== undefined
    this.refresh()
  }

  update = (change: (info: GroupInfo) => GroupInfo): void => {
    const confirmed = this.info.readConfirmed()
    if (confirmed) this.info.confirm(change(confirmed))
  }

  /** Shown at once and saved behind. */
  save = (change: Partial<GroupInfo>, send: () => Promise<void>): Promise<void> => this.info.save((info) => ({ ...info, ...change }), send)

  private notify(): void {
    for (const listener of this.listeners) listener()
  }
}

const groups = new Map<string, CachedGroupInfo>()
let isWatchingChanges = false

// Watched for as long as the app runs, so a change made while its screen is closed is not lost.
function watchChanges(): void {
  if (isWatchingChanges) return
  isWatchingChanges = true
  hostApi.onGroupInfoChanged((repo) => {
    for (const group of groups.values()) if (isSameRepo(group.repo, repo)) group.invalidate()
  })
}

export interface GroupInfoState {
  repo: WorldRepo
  /** Undefined only until the first read. */
  info?: GroupInfo
  errorMessage?: string
  refresh: () => void
  update: (change: (info: GroupInfo) => GroupInfo) => void
  save: (change: Partial<GroupInfo>, send: () => Promise<void>) => Promise<void>
}

/** Read once by the main screen and handed down, so the screens it opens are born filled in. */
export function useGroupInfo({ owner, name }: WorldRepo, accountLogin: string, refreshVersion = 0): GroupInfoState {
  const group = useMemo(() => {
    watchChanges()
    const key = `${accountLogin}/${owner}/${name}`.toLowerCase()
    const cached = groups.get(key)
    if (cached) return cached
    const entry = new CachedGroupInfo({ owner, name })
    groups.set(key, entry)
    return entry
  }, [owner, name, accountLogin])

  const info = useSyncExternalStore(group.subscribe, group.read)
  const errorMessage = useSyncExternalStore(group.subscribe, group.readError)
  useEffect(() => group.refresh(), [group, refreshVersion])
  return { repo: group.repo, info, errorMessage, refresh: group.refresh, update: group.update, save: group.save }
}
