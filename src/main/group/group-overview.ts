import type { GroupServiceDeps } from './group-service'
import { SavedGroups, type SignedIn } from './saved-groups'
import type { Group, GroupInfo, ModPack, WorldRepo } from '../../shared/contract'
import { DEFAULT_SERVER_OPTIONS, withoutLegacyDistances } from '../../shared/initial-states'
import { isRecentHostStart, isUploadLock } from '../../shared/host-lock'
import type { ServerActivity } from '../../shared/session-phases'
import { createGroupLease } from '../session/host-lease'
import { RouteChooser } from '../session/route-choice'
import { readDedicatedProperties } from '../session/minecraft/server-files'
import { getServerDir } from '../app/app-paths'
import { repoKey } from '../../shared/world-repo'
import { addedFiles } from '../mods/added-mods'
import { findPackFolder, packTitle, readInstalledModpack } from '../mods/detect-modpack'
import { listLauncherModFolders } from '../mods/local-mod-finder'
import { isPackGameOnly } from '../mods/pack-side'
import { openGroupStorage } from '../group-storage/open-group-storage'
import { requireGroupSettings } from './group-settings'

/** What a saved group looks like from outside: whether it is open and what it runs. */
export class GroupOverview {
  private readonly activityChecks = new Map<string, Promise<ServerActivity>>()

  constructor(private readonly deps: Pick<GroupServiceDeps, 'observeRemoteActivity'>, private readonly saved: SavedGroups) {}

  async getGroupActivity(repo: WorldRepo): Promise<ServerActivity> {
    const membership = await this.saved.requireGroup(repo)
    const key = `${membership.profile.account.login.toLowerCase()}/${repoKey(membership.group)}`
    const pending = this.activityChecks.get(key)
    if (pending) return pending
    const check = this.readGroupActivity(membership).finally(() => this.activityChecks.delete(key))
    this.activityChecks.set(key, check)
    return check
  }

  private async readGroupActivity({ credentials, group, profile }: SignedIn & { group: Group }): Promise<ServerActivity> {
    const observe = this.deps.observeRemoteActivity(group)
    const lease = createGroupLease(openGroupStorage(group, credentials), profile.account.login)
    const lock = await lease.findRemoteHost().catch((error: unknown) => {
      console.warn('Atividade do servidor não lida', error)
      return 'unavailable' as const
    })
    if (lock === 'unavailable') {
      observe(lock)
      return 'unreachable'
    }
    if (!lock) {
      observe()
      return 'closed'
    }
    if (isUploadLock(lock)) {
      observe({ lock, players: [], isReachable: true, isStarting: false })
      return 'transferring'
    }
    if (lock.closeRequestedBy) {
      observe({ lock, players: [], isReachable: true, isStarting: false })
      return 'stopping'
    }
    const route = await new RouteChooser().find(lock).catch(() => undefined)
    const isStarting = !route && isRecentHostStart(lock)
    observe({ lock, players: route?.players ?? [], isReachable: Boolean(route), isStarting })
    if (!route) return isStarting ? 'starting' : 'unreachable'
    return 'open'
  }

  async getGroupInfo(repo?: WorldRepo): Promise<GroupInfo> {
    const { credentials, group } = await this.saved.requireGroup(repo)
    const storage = openGroupStorage(group, credentials)
    const settings = await requireGroupSettings(storage)
    return {
      minecraftVersion: settings.minecraftVersion,
      loader: settings.mods?.loader,
      isOnlineMode: settings.isOnlineMode ?? true,
      serverOptions: withoutLegacyDistances({ ...DEFAULT_SERVER_OPTIONS, ...settings.serverOptions }),
      dedicatedProperties: await readDedicatedProperties(getServerDir(group), settings.serverOptions),
      mods: settings.mods && {
        name: settings.mods.name ?? (await this.localPackName(group, settings.mods)),
        count: settings.mods.files.filter((file) => !file.isAdded).length,
        isPackGameOnly: isPackGameOnly(settings.mods),
        added: addedFiles(settings.mods)
          .filter((file) => !file.isDependency)
          .map(({ name, title, sha1, isGameOnly = false }) => ({ name: title ?? name.replace(/\.jar$/i, ''), fileName: name, sha1, isGameOnly }))
      },
      owner: group.owner
    }
  }

  /** For a pack published before names were kept: only a PC that has it installed can still tell. */
  private async localPackName(group: Group, mods: ModPack): Promise<string | undefined> {
    try {
      const { modsSource } = group
      if (modsSource?.kind === 'curseforge') return undefined
      if (modsSource) {
        const installed = await readInstalledModpack(modsSource.folder)
        return installed && packTitle(installed)
      }
      const packNames = mods.files.filter((file) => !file.isAdded).map((file) => file.name)
      const found = await findPackFolder(packNames, await listLauncherModFolders())
      if (!found) return undefined
      await this.saved.rememberPackFolder(group, found.folder, mods.loader)
      return packTitle(found.pack)
    } catch (error) {
      console.warn('Nome do pack não lido', error)
      return undefined
    }
  }
}
