export const IpcChannel = {
  getProfile: 'profile:get',
  saveProfile: 'profile:save',
  joinGroup: 'group:join',
  createGroup: 'group:create',
  leaveGroup: 'group:leave',
  runChecks: 'checks:run',
  play: 'session:play',
  stop: 'session:stop',
  sessionStatus: 'session:status',
  openRadmin: 'radmin:open',
  pickWorldFolder: 'world:pick-folder',
  copyText: 'clipboard:copy',
  getLatestMinecraftVersion: 'minecraft:latest-version'
} as const
