import { useCallback, useEffect, useRef, useState } from 'react'
import type { GroupInfo, InstalledPack, PcMod, PendingMod, TransferProgress } from '../../../shared/contract'
import { withoutModSuffix } from '../../../shared/pack-file'
import { hostApi, describeError } from '../app/glub-glub-host'
import { INSTALLED_PACKS_KEY, pcModsKey } from './cache-keys'
import { useAsyncAction } from './use-async-action'
import type { GroupInfoState } from './use-group-info'
import { useLoadedValue } from './use-loaded-value'
import { useSubscription } from './use-subscription'

type ModsSummary = GroupInfo['mods']

const PENDING_CHECK_MS = 5_000

const loadInstalledPacks = () => hostApi.listInstalledPacks()

const fileName = (path: string): string => withoutModSuffix(path.split(/[\\/]/).pop()!)
// The pack is told apart by its name and each extra by its hash.
const keysOf = (mods: ModsSummary): string[] => [...(mods?.name ? [mods.name] : []), ...(mods?.added.map((mod) => mod.sha1) ?? [])]

/** What the group plays with, what this PC could add to it, and the changes on their way. */
export function useGroupMods({ repo, info, errorMessage: infoError, refresh, update, save: saveInfo }: GroupInfoState, canEdit: boolean) {
  const isLoaded = info !== undefined
  const mods = info?.mods
  const revision = keysOf(mods).join()
  // Others change the mods too, so opening the screen reads them again.
  useEffect(refresh, [refresh])
  const { value: packs } = useLoadedValue(loadInstalledPacks, { isEnabled: canEdit, cacheKey: INSTALLED_PACKS_KEY })
  // What the group already has is left out, so a change there makes another list.
  const loadPcMods = useCallback(() => hostApi.listPcMods(), [revision])
  const { value: pcMods, errorMessage: pcModsError } = useLoadedValue(loadPcMods, { isEnabled: canEdit && isLoaded, cacheKey: pcModsKey(repo) })
  const { isBusy, errorMessage, run } = useAsyncAction()
  const removal = useAsyncAction()
  /** The group takes one change at a time, so each waits for the removals asked before it. */
  const removals = useRef<Promise<unknown>>(Promise.resolve())
  const [markError, setMarkError] = useState<string>()
  /** Names on their way to GitHub, listed right away so the pick is seen to have worked. */
  const [sending, setSending] = useState<string[]>([])
  /** What this visit sent, kept marked so the arrival is seen too. */
  const [sent, setSent] = useState<string[]>([])
  // Only a big upload reports bytes, and it is kept if this screen is left and opened again.
  const uploadId: string | undefined = useSubscription(hostApi.onModUpload, undefined)
  const progress: TransferProgress | undefined = useSubscription(hostApi.onModsProgress, undefined)

  const [pending, setPending] = useState<PendingMod[]>([])
  const refreshPending = useCallback(async () => setPending(await hostApi.listPendingMods()), [])

  const isOutside = (mod: PcMod) =>
    !sending.includes(mod.name) && !pending.some((waiting) => waiting.path === mod.path) && !mods?.added.some((inGroup) => inGroup.fileName === mod.fileName)

  const change = async (action: () => Promise<void>): Promise<ModsSummary> => {
    let next = mods
    await run(async () => {
      await removals.current
      await action()
      next = (await hostApi.getGroupInfo()).mods
      update((current) => ({ ...current, mods: next }))
    })
    return next
  }
  const send = async (names: string[], action: () => Promise<void>) => {
    setSending(names)
    const before = new Set(keysOf(mods))
    try {
      setSent(keysOf(await change(action)).filter((key) => !before.has(key)))
      await refreshPending()
    } finally {
      setSending([])
    }
  }
  const remove = async (action: () => Promise<void>, without: (current: NonNullable<ModsSummary>) => NonNullable<ModsSummary>) => {
    const previous = removals.current
    const removing = removal.run(async () => {
      await previous
      await action()
    })
    removals.current = removing
    if (!(await removing)) return undefined
    return () => {
      update((current) => {
        const left = current.mods && without(current.mods)
        return { ...current, mods: left && (left.count > 0 || left.added.length > 0) ? left : undefined }
      })
      refresh()
    }
  }

  const reload = async () => {
    const { mods: applied } = await hostApi.getGroupInfo()
    update((current) => ({ ...current, mods: applied }))
  }
  const mark = async (marked: NonNullable<typeof mods>, save: () => Promise<void>) => {
    setMarkError(undefined)
    try {
      await saveInfo({ mods: marked }, save)
    } catch (error) {
      setMarkError(describeError(error))
    }
  }
  const setGameOnly = async (sha1: string, isGameOnly: boolean) => {
    if (!mods) return
    await mark({ ...mods, added: mods.added.map((mod) => (mod.sha1 === sha1 ? { ...mod, isGameOnly } : mod)) }, () => hostApi.setModGameOnly(repo, sha1, isGameOnly))
  }
  const setPackGameOnly = async (isGameOnly: boolean) => {
    if (!mods) return
    await mark({ ...mods, isPackGameOnly: isGameOnly }, () => hostApi.setPackGameOnly(repo, isGameOnly))
  }
  // The server may close while this screen is open, and then what waited goes up on its own.
  useEffect(() => {
    const check = () => refreshPending().catch((error: unknown) => console.warn('Mods pendentes não lidos', error))
    void check()
    const interval = setInterval(() => void check(), PENDING_CHECK_MS)
    return () => clearInterval(interval)
  }, [refreshPending])

  return {
    pending,
    removePending: async (path: string) =>
      (await removal.run(() => hostApi.removePendingMod(path))) ? () => setPending((waiting) => waiting.filter((mod) => mod.path !== path)) : undefined,
    reload,
    mods,
    revision,
    isLoaded,
    progress,
    cancelUpload: uploadId ? () => hostApi.cancelModUpload(uploadId).catch((error) => setMarkError(describeError(error))) : undefined,
    sending,
    errorMessage: errorMessage ?? removal.errorMessage ?? markError ?? pcModsError ?? infoError,
    isLocked: !isLoaded || sending.length > 0 || !!uploadId || progress !== undefined,
    /** True while the file dialog is open, before anything has a name to be listed by. */
    isPicking: isBusy && sending.length === 0,
    hasPack: mods !== undefined && mods.count > 0,
    added: mods?.added ?? [],
    outside: pcMods?.filter(isOutside) ?? [],
    packs: packs ?? [],
    wasSent: (key: string | undefined) => key !== undefined && sent.includes(key),
    pickFiles: () =>
      run(async () => {
        const paths = await hostApi.pickModFiles()
        if (paths.length > 0) await send(paths.map(fileName), () => hostApi.addMods(paths))
      }),
    addPcMod: (mod: PcMod) => send([mod.name], () => hostApi.addMods([mod.path])),
    addPack: (pack: InstalledPack) => send([pack.name], () => hostApi.publishMods(pack.folder)),
    removePack: () => remove(() => hostApi.removePack(), (current) => ({ ...current, name: undefined, count: 0, isPackGameOnly: false })),
    removeMod: (sha1: string) => remove(() => hostApi.removeAddedMod(sha1), (current) => ({ ...current, added: current.added.filter((mod) => mod.sha1 !== sha1) })),
    setGameOnly,
    setPackGameOnly
  }
}
