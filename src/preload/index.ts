import { contextBridge, ipcRenderer } from 'electron'
import type { GlubGlubHostApi, SessionStatus, SyncStatus, WorldRepo } from '../shared/contract'
import { IpcChannel } from '../shared/ipc-channels'
import { repoKey } from '../shared/world-repo'
import { keepLatest } from './latest-value'

const invoke = (channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args)

const subscribeState = <Payload>(channel: string, keyOf?: (payload: Payload) => string) =>
  keepLatest<Payload>((receive) => void ipcRenderer.on(channel, (_event, payload: Payload) => receive(payload)), keyOf)

const statusKey = ({ repo }: { repo?: WorldRepo }) => repo ? repoKey(repo) : ''

/** For what happens rather than what is: a screen opened later must not hear it. */
function subscribeEvent<Payload>(channel: string): (listener: (payload: Payload) => void) => () => void {
  return (listener) => {
    const forward = (_event: unknown, payload: Payload): void => listener(payload)
    ipcRenderer.on(channel, forward)
    return () => ipcRenderer.removeListener(channel, forward)
  }
}

const api: GlubGlubHostApi = {
  getProfile: () => invoke(IpcChannel.getProfile),
  setPhotoSource: (source) => invoke(IpcChannel.setPhotoSource, source),
  choosePhoto: () => invoke(IpcChannel.choosePhoto),
  chooseSkin: () => invoke(IpcChannel.chooseSkin),
  removeSkin: () => invoke(IpcChannel.removeSkin),
  startLogin: () => invoke(IpcChannel.startLogin),
  finishLogin: () => invoke(IpcChannel.finishLogin),
  signInWithGoogle: () => invoke(IpcChannel.signInWithGoogle),
  cancelLogin: () => invoke(IpcChannel.cancelLogin),
  logout: (kind) => invoke(IpcChannel.logout, kind),
  listMinecraftVersions: () => invoke(IpcChannel.listMinecraftVersions),
  createGroup: (request) => invoke(IpcChannel.createGroup, request),
  moveGroup: (repo, storage, isOldErased) => invoke(IpcChannel.moveGroup, repo, storage, isOldErased),
  cancelGroupMove: () => invoke(IpcChannel.cancelGroupMove),
  requestJoin: (repo) => invoke(IpcChannel.requestJoin, repo),
  requestJoinWithCode: (inviteCode) => invoke(IpcChannel.requestJoinWithCode, inviteCode),
  cancelJoin: () => invoke(IpcChannel.cancelJoin),
  answerJoinRequest: (login, isAccepted) => invoke(IpcChannel.answerJoinRequest, login, isAccepted),
  switchGroup: (repo) => invoke(IpcChannel.switchGroup, repo),
  leaveGroup: ({ owner, name }) => invoke(IpcChannel.leaveGroup, { owner, name }),
  deleteGroup: ({ owner, name }) => invoke(IpcChannel.deleteGroup, { owner, name }),
  readInviteCode: (repo) => invoke(IpcChannel.readInviteCode, repo),
  renameGroup: ({ owner, name }, value) => invoke(IpcChannel.renameGroup, { owner, name }, value),
  removeMember: ({ owner, name }, login) => invoke(IpcChannel.removeMember, { owner, name }, login),
  inviteMember: ({ owner, name }, login) => invoke(IpcChannel.inviteMember, { owner, name }, login),
  listInvitedLogins: ({ owner, name }) => invoke(IpcChannel.listInvitedLogins, { owner, name }),
  listReceivedInvites: () => invoke(IpcChannel.listReceivedInvites),
  declineInvite: (repo) => invoke(IpcChannel.declineInvite, repo),
  replaceWorld: ({ owner, name }, folder) => invoke(IpcChannel.replaceWorld, { owner, name }, folder),
  deleteWorld: ({ owner, name }, newWorld) => invoke(IpcChannel.deleteWorld, { owner, name }, newWorld),
  publishMods: (folder) => invoke(IpcChannel.publishMods, folder),
  checkModsUpdate: () => invoke(IpcChannel.checkModsUpdate),
  updateMods: () => invoke(IpcChannel.updateMods),
  removePack: () => invoke(IpcChannel.removePack),
  listInstalledPacks: () => invoke(IpcChannel.listInstalledPacks),
  readPackTarget: (path) => invoke(IpcChannel.readPackTarget, path),
  listPcMods: () => invoke(IpcChannel.listPcMods),
  pickModFiles: () => invoke(IpcChannel.pickModFiles),
  addMods: (paths) => invoke(IpcChannel.addMods, paths),
  listPendingMods: () => invoke(IpcChannel.listPendingMods),
  removePendingMod: (path) => invoke(IpcChannel.removePendingMod, path),
  removeAddedMod: (sha1) => invoke(IpcChannel.removeAddedMod, sha1),
  setModGameOnly: (repo, sha1, isGameOnly) => invoke(IpcChannel.setModGameOnly, repo, sha1, isGameOnly),
  setPackGameOnly: (repo, isGameOnly) => invoke(IpcChannel.setPackGameOnly, repo, isGameOnly),
  listMembers: (repo) => invoke(IpcChannel.listMembers, repo),
  getGroupInfo: (repo) => invoke(IpcChannel.getGroupInfo, repo),
  getGroupActivity: (repo) => invoke(IpcChannel.getGroupActivity, repo),
  runChecks: () => invoke(IpcChannel.runChecks),
  listLauncherShortcuts: () => invoke(IpcChannel.listLauncherShortcuts),
  returnToGame: ({ owner, name }) => invoke(IpcChannel.returnToGame, { owner, name }),
  openLauncher: (launcher) => invoke(IpcChannel.openLauncher, launcher),
  play: ({ owner, name }, mode) => invoke(IpcChannel.play, { owner, name }, mode),
  markStall: (id) => invoke(IpcChannel.markStall, id),
  onChunkRecording: subscribeState(IpcChannel.chunkRecording),
  diagnoseChunks: ({ owner, name }) => invoke(IpcChannel.diagnoseChunks, { owner, name }),
  stop: ({ owner, name }) => invoke(IpcChannel.stop, { owner, name }),
  closeRemoteServer: ({ owner, name }, { login, startedAt }) => invoke(IpcChannel.closeRemoteServer, { owner, name }, { login, startedAt }),
  installUpdate: () => invoke(IpcChannel.installUpdate),
  openRadmin: () => invoke(IpcChannel.openRadmin),
  installRadmin: () => invoke(IpcChannel.installRadmin),
  openExternal: (url) => invoke(IpcChannel.openExternal, url),
  pickWorldFolder: () => invoke(IpcChannel.pickWorldFolder),
  openGroupFolder: (folder) => invoke(IpcChannel.openGroupFolder, folder),
  pickMinecraftFolder: () => invoke(IpcChannel.pickMinecraftFolder),
  pickBackupsFolder: () => invoke(IpcChannel.pickBackupsFolder),
  resetBackupsFolder: () => invoke(IpcChannel.resetBackupsFolder),
  setBackupLimit: (limit) => invoke(IpcChannel.setBackupLimit, limit),
  getServerMemory: () => invoke(IpcChannel.getServerMemory),
  setServerMemory: (memoryMb) => invoke(IpcChannel.setServerMemory, memoryMb),
  joinRadmin: () => invoke(IpcChannel.joinRadmin),
  updateRadmin: ({ owner, name }, network, password) => invoke(IpcChannel.updateRadmin, { owner, name }, network, password),
  setOperator: ({ owner, name }, login, isOperator) => invoke(IpcChannel.setOperator, { owner, name }, login, isOperator),
  setCommandAccess: ({ owner, name }, login, access) => invoke(IpcChannel.setCommandAccess, { owner, name }, login, access),
  kickMember: ({ owner, name }, login) => invoke(IpcChannel.kickMember, { owner, name }, login),
  setMinecraftVersion: (repo, version) => invoke(IpcChannel.setMinecraftVersion, repo, version),
  setOnlineMode: (repo, isOnlineMode) => invoke(IpcChannel.setOnlineMode, repo, isOnlineMode),
  setServerOptions: (repo, options) => invoke(IpcChannel.setServerOptions, repo, options),
  listBackups: () => invoke(IpcChannel.listBackups),
  deleteLocalBackup: ({ owner, name }, value) => invoke(IpcChannel.deleteLocalBackup, { owner, name }, value),
  cancelTransfer: () => invoke(IpcChannel.cancelTransfer),
  setAutoSync: (isEnabled) => invoke(IpcChannel.setAutoSync, isEnabled),
  setOpensAtLogin: (opensAtLogin) => invoke(IpcChannel.setOpensAtLogin, opensAtLogin),
  setSyncInterval: (minutes) => invoke(IpcChannel.setSyncInterval, minutes),
  getAppVersion: () => invoke(IpcChannel.getAppVersion),
  checkForUpdate: () => invoke(IpcChannel.checkForUpdate),
  openLogsFolder: () => invoke(IpcChannel.openLogsFolder),
  readClipboard: () => invoke(IpcChannel.readClipboard),
  copyText: (text) => invoke(IpcChannel.copyText, text),
  minimizeWindow: () => invoke(IpcChannel.minimizeWindow),
  toggleMaximizeWindow: () => invoke(IpcChannel.toggleMaximizeWindow),
  closeWindow: () => invoke(IpcChannel.closeWindow),
  startWindowResize: (edge) => invoke(IpcChannel.startWindowResize, edge),
  stopWindowResize: () => invoke(IpcChannel.stopWindowResize),
  onProfile: subscribeState(IpcChannel.profile),
  onStatus: subscribeState<SessionStatus>(IpcChannel.sessionStatus, statusKey),
  onSyncStatus: subscribeState<SyncStatus>(IpcChannel.syncStatus, statusKey),
  onNearbyGroups: subscribeState(IpcChannel.nearbyGroups),
  onPresence: subscribeState(IpcChannel.presence),
  onGroupActivity: subscribeState(IpcChannel.groupActivity),
  onGroupInfoChanged: subscribeEvent(IpcChannel.groupInfoChanged),
  onJoinState: subscribeState(IpcChannel.joinState),
  onJoinRequests: subscribeState(IpcChannel.joinRequests),
  onUpdate: subscribeState(IpcChannel.updateState),
  cancelModUpload: (id) => invoke(IpcChannel.cancelModUpload, id),
  onModUpload: subscribeState(IpcChannel.modUpload),
  onModsProgress: subscribeState(IpcChannel.modsProgress),
  onGroupMoveProgress: subscribeState(IpcChannel.groupMoveProgress),
  onWindowState: subscribeState(IpcChannel.windowState),
  onWindowHidden: subscribeEvent(IpcChannel.windowHidden)
}

contextBridge.exposeInMainWorld('glubGlubHost', api)
