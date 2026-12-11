export interface SyncFacts {
  hasLocalWorld: boolean
  hasRemoteWorld: boolean
  /** Unsent hosting progress, or files that differ from the last synced state (singleplayer). */
  isLocalChanged: boolean
  /** The world branch is no longer the commit the local world came from. */
  isRemoteMoved: boolean
  /** The remote world files differ from the last synced state; a settings-only commit moves the branch but not this. */
  isRemoteWorldChanged: boolean
}

export type SyncAction = 'none' | 'download' | 'upload' | 'keep-copy'

/**
 * The remote world is the official one: it wins every tie, and a local change it would overwrite
 * is kept aside as a copy instead. A missing local world never uploads, or it would erase the real one.
 */
export function decideSync(facts: SyncFacts): SyncAction {
  // A group without a world still has server files to download.
  if (!facts.hasLocalWorld) return facts.hasRemoteWorld || facts.isRemoteMoved ? 'download' : 'none'
  if (facts.isLocalChanged) return facts.isRemoteWorldChanged ? 'keep-copy' : 'upload'
  return facts.isRemoteMoved ? 'download' : 'none'
}
