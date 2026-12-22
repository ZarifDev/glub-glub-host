import { useCallback, useEffect, useState } from 'react'
import type { GroupInfo, InstalledPack, PcMod, PendingMod, TransferProgress } from '../../../shared/contract'
import { hostApi, describeError } from '../app/glub-glub-host'
import { INSTALLED_PACKS_KEY, pcModsKey } from './cache-keys'
import { useAsyncAction } from './use-async-action'
import type { GroupInfoState } from './use-group-info'
import { useLoadedValue } from './use-loaded-value'
import { useSubscription } from './use-subscription'

type ModsSummary = GroupInfo['mods']

/** Stands for the pack in the place of an added mod's hash. */
export const PACK_ITEM = 'pack'

const PENDING_CHECK_MS = 5_000

const loadInstalledPacks = () => hostApi.listInstalledPacks()

const fileName = (path: string): string => path.split(/[\\/]/).pop()!.replace(/\.(jar|zip)$/i, '')
// The pack is told apart by its name and each extra by its hash.
const keysOf = (mods: ModsSummary): string[] => [...(mods?.name ? [mods.name] : []), ...(mods?.added.map((mod) => mod.sha1) ?? [])]

/** What the group plays with, what this PC could add to it, and the changes on their way. */
export function useGroupMods({ repo, info, errorMessage: infoError, refresh, update }: GroupInfoState, canEdit: boolean) {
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
  const [removing, setRemoving] = useState<string>()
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
      await action()
      next = (await hostApi.getGroupInfo()).mods
      update({ mods: next })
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
  // Leaves the list at once, and comes back with the message when it could not be taken out.
  const remove = async (item: string, action: () => Promise<void>) => {
    setRemoving(item)
    await change(action)
    setRemoving(undefined)
  }

  const reload = async () => void (await change(async () => undefined))
  // Shows at once and never locks the screen; a save that fails puts back what the group really has.
  const setGameOnly = async (sha1: string, isGameOnly: boolean) => {
    if (!mods) return
    setMarkError(undefined)
    update({ mods: { ...mods, added: mods.added.map((mod) => (mod.sha1 === sha1 ? { ...mod, isGameOnly } : mod)) } })
    try {
      await hostApi.setModGameOnly(sha1, isGameOnly)
    } catch (error) {
      await reload()
      setMarkError(describeError(error))
    }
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
    removePending: (path: string) =>
      run(async () => {
        await hostApi.removePendingMod(path)
        await refreshPending()
      }),
    reload,
    mods,
    revision,
    isLoaded,
    progress,
    cancelUpload: uploadId ? () => hostApi.cancelModUpload(uploadId).catch((error) => setMarkError(describeError(error))) : undefined,
    sending,
    errorMessage: errorMessage ?? markError ?? pcModsError ?? infoError,
    isLocked: !isLoaded || isBusy || !!uploadId || progress !== undefined,
    /** True while the file dialog is open, before anything has a name to be listed by. */
    isPicking: isBusy && removing === undefined && sending.length === 0,
    hasPack: mods !== undefined && mods.count > 0 && removing !== PACK_ITEM,
    added: mods?.added.filter((mod) => mod.sha1 !== removing) ?? [],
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
    removePack: () => remove(PACK_ITEM, () => hostApi.removePack()),
    removeMod: (sha1: string) => remove(sha1, () => hostApi.removeAddedMod(sha1)),
    setGameOnly
  }
}
