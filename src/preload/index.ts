import { contextBridge, ipcRenderer } from 'electron'
import type { GlubGlubHostApi } from '../shared/contract'
import { IpcChannel } from '../shared/ipc-channels'

const invoke = (channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args)

function subscribe<Payload>(channel: string): (listener: (payload: Payload) => void) => () => void {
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
  saveProfile: (profile) => invoke(IpcChannel.saveProfile, profile),
  startLogin: () => invoke(IpcChannel.startLogin),
  finishLogin: () => invoke(IpcChannel.finishLogin),
  cancelLogin: () => invoke(IpcChannel.cancelLogin),
  logout: () => invoke(IpcChannel.logout),
  listWorldRepos: () => invoke(IpcChannel.listWorldRepos),
  listMinecraftVersions: () => invoke(IpcChannel.listMinecraftVersions),
  createGroup: (request) => invoke(IpcChannel.createGroup, request),
  requestJoin: (repo) => invoke(IpcChannel.requestJoin, repo),
  requestJoinWithCode: (inviteCode) => invoke(IpcChannel.requestJoinWithCode, inviteCode),
  cancelJoin: () => invoke(IpcChannel.cancelJoin),
  answerJoinRequest: (login, isAccepted) => invoke(IpcChannel.answerJoinRequest, login, isAccepted),
  switchGroup: (repo) => invoke(IpcChannel.switchGroup, repo),
  leaveGroup: () => invoke(IpcChannel.leaveGroup),
  readInviteCode: () => invoke(IpcChannel.readInviteCode),
  renameGroup: (name) => invoke(IpcChannel.renameGroup, name),
  removeMember: (login) => invoke(IpcChannel.removeMember, login),
  replaceWorld: (folder) => invoke(IpcChannel.replaceWorld, folder),
  deleteWorld: () => invoke(IpcChannel.deleteWorld),
  publishMods: (folder) => invoke(IpcChannel.publishMods, folder),
  checkModsUpdate: () => invoke(IpcChannel.checkModsUpdate),
  updateMods: () => invoke(IpcChannel.updateMods),
  removePack: () => invoke(IpcChannel.removePack),
  listInstalledPacks: () => invoke(IpcChannel.listInstalledPacks),
  listPcMods: () => invoke(IpcChannel.listPcMods),
  pickModFiles: () => invoke(IpcChannel.pickModFiles),
  addMods: (paths) => invoke(IpcChannel.addMods, paths),
  listPendingMods: () => invoke(IpcChannel.listPendingMods),
  removePendingMod: (path) => invoke(IpcChannel.removePendingMod, path),
  removeAddedMod: (sha1) => invoke(IpcChannel.removeAddedMod, sha1),
  listMembers: (repo) => invoke(IpcChannel.listMembers, repo),
  getGroupInfo: (repo) => invoke(IpcChannel.getGroupInfo, repo),
  runChecks: () => invoke(IpcChannel.runChecks),
  play: () => invoke(IpcChannel.play),
  stop: () => invoke(IpcChannel.stop),
  installUpdate: () => invoke(IpcChannel.installUpdate),
  openRadmin: () => invoke(IpcChannel.openRadmin),
  installRadmin: () => invoke(IpcChannel.installRadmin),
  openExternal: (url) => invoke(IpcChannel.openExternal, url),
  pickWorldFolder: () => invoke(IpcChannel.pickWorldFolder),
  openGroupFolder: (folder) => invoke(IpcChannel.openGroupFolder, folder),
  pickMinecraftFolder: () => invoke(IpcChannel.pickMinecraftFolder),
  setBackupLimit: (limit) => invoke(IpcChannel.setBackupLimit, limit),
  joinRadmin: () => invoke(IpcChannel.joinRadmin),
  updateRadmin: (network, password) => invoke(IpcChannel.updateRadmin, network, password),
  addMember: (login) => invoke(IpcChannel.addMember, login),
  listInvites: () => invoke(IpcChannel.listInvites),
  reinvite: (login) => invoke(IpcChannel.reinvite, login),
  setOperator: (login, isOperator) => invoke(IpcChannel.setOperator, login, isOperator),
  setMinecraftVersion: (version) => invoke(IpcChannel.setMinecraftVersion, version),
  setOnlineMode: (isOnlineMode) => invoke(IpcChannel.setOnlineMode, isOnlineMode),
  listBackups: () => invoke(IpcChannel.listBackups),
  deleteLocalBackup: (name) => invoke(IpcChannel.deleteLocalBackup, name),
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
  onProfile: subscribe(IpcChannel.profile),
  onStatus: subscribe(IpcChannel.sessionStatus),
  onSyncStatus: subscribe(IpcChannel.syncStatus),
  onNearbyGroups: subscribe(IpcChannel.nearbyGroups),
  onJoinState: subscribe(IpcChannel.joinState),
  onJoinRequests: subscribe(IpcChannel.joinRequests),
  onUpdate: subscribe(IpcChannel.updateState),
  onModsProgress: subscribe(IpcChannel.modsProgress),
  onWindowState: subscribe(IpcChannel.windowState),
  onWindowHidden: subscribe(IpcChannel.windowHidden)
}

contextBridge.exposeInMainWorld('glubGlubHost', api)
