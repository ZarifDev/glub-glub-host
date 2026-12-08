import { contextBridge, ipcRenderer } from 'electron'
import type { MineServerApi } from '../shared/contract'
import { IpcChannel } from '../shared/ipc-channels'

const invoke = (channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args)

function subscribe<Payload>(channel: string): (listener: (payload: Payload) => void) => () => void {
  return (listener) => {
    const forward = (_event: unknown, payload: Payload): void => listener(payload)
    ipcRenderer.on(channel, forward)
    return () => ipcRenderer.removeListener(channel, forward)
  }
}

const api: MineServerApi = {
  getProfile: () => invoke(IpcChannel.getProfile),
  saveProfile: (profile) => invoke(IpcChannel.saveProfile, profile),
  startLogin: () => invoke(IpcChannel.startLogin),
  finishLogin: () => invoke(IpcChannel.finishLogin),
  logout: () => invoke(IpcChannel.logout),
  listWorldRepos: () => invoke(IpcChannel.listWorldRepos),
  createGroup: (request) => invoke(IpcChannel.createGroup, request),
  requestJoin: (group) => invoke(IpcChannel.requestJoin, group),
  requestJoinWithCode: (inviteCode) => invoke(IpcChannel.requestJoinWithCode, inviteCode),
  cancelJoin: () => invoke(IpcChannel.cancelJoin),
  answerJoinRequest: (login, isAccepted) => invoke(IpcChannel.answerJoinRequest, login, isAccepted),
  leaveGroup: () => invoke(IpcChannel.leaveGroup),
  runChecks: () => invoke(IpcChannel.runChecks),
  getLatestMinecraftVersion: () => invoke(IpcChannel.getLatestMinecraftVersion),
  play: () => invoke(IpcChannel.play),
  stop: () => invoke(IpcChannel.stop),
  installUpdate: () => invoke(IpcChannel.installUpdate),
  openRadmin: () => invoke(IpcChannel.openRadmin),
  openExternal: (url) => invoke(IpcChannel.openExternal, url),
  pickWorldFolder: () => invoke(IpcChannel.pickWorldFolder),
  copyText: (text) => invoke(IpcChannel.copyText, text),
  onStatus: subscribe(IpcChannel.sessionStatus),
  onNearbyGroups: subscribe(IpcChannel.nearbyGroups),
  onJoinState: subscribe(IpcChannel.joinState),
  onJoinRequests: subscribe(IpcChannel.joinRequests),
  onUpdate: subscribe(IpcChannel.updateState)
}

contextBridge.exposeInMainWorld('mineServer', api)
