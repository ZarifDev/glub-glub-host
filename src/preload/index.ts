import { contextBridge, ipcRenderer } from 'electron'
import type { MineServerAppApi } from '../shared/app-api'
import type { SessionStatus } from '../shared/contract'
import { IpcChannel } from '../shared/ipc-channels'

const invoke = (channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args)

const api: MineServerAppApi = {
  getProfile: () => invoke(IpcChannel.getProfile),
  saveProfile: (profile) => invoke(IpcChannel.saveProfile, profile),
  joinGroup: (inviteCode) => invoke(IpcChannel.joinGroup, inviteCode),
  createGroup: (request) => invoke(IpcChannel.createGroup, request),
  leaveGroup: () => invoke(IpcChannel.leaveGroup),
  runChecks: () => invoke(IpcChannel.runChecks),
  play: () => invoke(IpcChannel.play),
  stop: () => invoke(IpcChannel.stop),
  openRadmin: () => invoke(IpcChannel.openRadmin),
  pickWorldFolder: () => invoke(IpcChannel.pickWorldFolder),
  copyText: (text) => invoke(IpcChannel.copyText, text),
  getLatestMinecraftVersion: () => invoke(IpcChannel.getLatestMinecraftVersion),
  onStatus: (listener) => {
    const forward = (_event: unknown, status: SessionStatus): void => listener(status)
    ipcRenderer.on(IpcChannel.sessionStatus, forward)
    return () => ipcRenderer.removeListener(IpcChannel.sessionStatus, forward)
  }
}

contextBridge.exposeInMainWorld('mineServer', api)
