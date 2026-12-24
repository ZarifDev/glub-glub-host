const PROFILE = 'com.mojang.authlib.GameProfile'
const GAME = 'net.minecraft'
const MINECRAFT = `${GAME}.client.Minecraft`
const GUI = `${GAME}.client.gui.Gui`
const SCREENS = `${GAME}.client.gui.screens`
const SCREEN = `${SCREENS}.Screen`
const SERVER = `${GAME}.server.MinecraftServer`
const PLAYER_LIST = `${GAME}.server.players.PlayerList`
const PERSON = `${GAME}.server.players.NameAndId`
const PLAYER = `${GAME}.server.level.ServerPlayer`
const ENTITY = `${GAME}.world.entity.Entity`
const LIVING = `${GAME}.world.entity.LivingEntity`
const LEVEL = `${GAME}.world.level.Level`
const BORDER = `${GAME}.world.level.border.WorldBorder`
const LEVEL_DATA = `${GAME}.world.level.storage`
const STORAGE = `${LEVEL_DATA}.LevelStorageSource`
const COMPONENT = `${GAME}.network.chat.Component`
const CONNECTION = `${GAME}.network.Connection`
const WINDOW = 'com.mojang.blaze3d.platform.Window'
const WATCHDOG = 'com.mojang.blaze3d.platform.ClientShutdownWatchdog'
const OPEN_FLOWS = `${SCREENS}.worldselection.WorldOpenFlows`
const CHUNK_STATUSES = [`${GAME}.world.level.chunk.ChunkStatus`, `${GAME}.world.level.chunk.status.ChunkStatus`]
const ADDRESSES = [`${GAME}.client.multiplayer.ServerAddress`, `${GAME}.client.multiplayer.resolver.ServerAddress`]
const CLIENT_LEVELS = [`${GAME}.world.level.Level`, `${GAME}.client.multiplayer.ClientLevel`, `${GAME}.client.multiplayer.MultiPlayerLevel`]
const LISTENERS = [`${GAME}.server.network.ServerCommonPacketListenerImpl`, `${GAME}.server.network.ServerGamePacketListenerImpl`]
const ANY = '*'

/**
 * The parts of the game that agent/ asks for, under the names its authors gave, as "class#field" or
 * "class#method(what it takes)". Several when versions differ; the star takes any.
 */
export const GAME_PARTS: Record<string, string[]> = {
  getInstance: [`${MINECRAFT}#getInstance()`],
  getSingleplayerServer: [`${MINECRAFT}#getSingleplayerServer()`],
  singleplayerServer: [`${MINECRAFT}#singleplayerServer`],
  isLocalServer: [`${MINECRAFT}#isLocalServer`],
  pendingConnection: [`${MINECRAFT}#pendingConnection`],
  player: [`${MINECRAFT}#player`],
  level: [`${MINECRAFT}#level`, `${ENTITY}#level`, `${ENTITY}#level()`, `${GAME}.world.entity.ItemOwner#level()`],
  getUser: [`${MINECRAFT}#getUser()`],
  uuid: [`${GAME}.client.User#uuid`],
  gui: [`${MINECRAFT}#gui`],
  screen: [`${MINECRAFT}#screen`, `${GUI}#screen`],
  overlay: [`${MINECRAFT}#overlay`, `${GUI}#overlay()`],
  setScreen: [`${MINECRAFT}#setScreen(${SCREEN})`, `${GUI}#setScreen(${SCREEN})`],
  runTick: [`${MINECRAFT}#runTick(boolean)`],
  stop: [`${MINECRAFT}#stop()`],
  stopSounds: [`${GAME}.client.sounds.SoundManager#stop()`],
  soundManager: [`${MINECRAFT}#soundManager`],
  noRender: [`${MINECRAFT}#noRender`],
  window: [`${MINECRAFT}#window`],
  getWindow: [`${WINDOW}#getWindow()`, `${WINDOW}#handle()`],
  isFullscreen: [`${WINDOW}#isFullscreen()`],
  fullscreen: [`${WINDOW}#fullscreen`],
  toggleFullScreen: [`${WINDOW}#toggleFullScreen()`],
  setFullscreen: [`${WINDOW}#setFullscreen(boolean)`],
  startShutdownWatchdog: [`${WATCHDOG}#startShutdownWatchdog(${ANY})`],
  shouldClose: [`${WINDOW}#shouldClose`],
  clearLevel: [`${MINECRAFT}#clearLevel(${SCREEN})`, `${MINECRAFT}#disconnect(${SCREEN})`, `${MINECRAFT}#disconnect(${SCREEN},boolean)`],
  leaveLevel: [`${MINECRAFT}#clearLevel(${SCREEN})`, `${MINECRAFT}#disconnect(${SCREEN})`, `${MINECRAFT}#disconnect(${SCREEN},boolean)`, `${MINECRAFT}#disconnect(${SCREEN},boolean,boolean)`],
  disconnectLevel: CLIENT_LEVELS.flatMap((level) => [`${level}#disconnect()`, `${level}#disconnect(${COMPONENT})`]),
  isSameThread: [`${GAME}.util.thread.BlockableEventLoop#isSameThread()`],
  managedBlock: [`${GAME}.util.thread.BlockableEventLoop#managedBlock(java.util.function.BooleanSupplier)`],
  getLevelSource: [`${MINECRAFT}#getLevelSource()`],
  levelExists: [`${STORAGE}#levelExists(java.lang.String)`],
  createWorldOpenFlows: [`${MINECRAFT}#createWorldOpenFlows()`],
  openWorld: [
    `${OPEN_FLOWS}#openWorld(java.lang.String,java.lang.Runnable)`,
    `${OPEN_FLOWS}#checkForBackupAndLoad(java.lang.String,java.lang.Runnable)`,
    `${OPEN_FLOWS}#loadLevel(${SCREEN},java.lang.String)`,
    `${MINECRAFT}#loadLevel(java.lang.String)`,
    `${MINECRAFT}#selectLevel(java.lang.String,java.lang.String,${GAME}.world.level.LevelSettings)`
  ],
  connect: [`${SCREENS}.ConnectScreen#connect(${ANY})`],
  parent: [`${SCREENS}.ConnectScreen#parent`],
  getHost: ADDRESSES.map((address) => `${address}#getHost()`),
  getPort: ADDRESSES.map((address) => `${address}#getPort()`),
  isRunning: [`${SERVER}#isRunning()`],
  isShutdown: [`${SERVER}#isShutdown()`],
  tickServer: [`${SERVER}#tickServer(java.util.function.BooleanSupplier)`],
  getWorldData: [`${SERVER}#getWorldData()`],
  getLevelData: [`${LEVEL}#getLevelData()`, `${GAME}.world.level.LevelAccessor#getLevelData()`],
  getLevelName: [`${LEVEL_DATA}.WorldData#getLevelName()`, `${LEVEL_DATA}.LevelData#getLevelName()`],
  loadedPlayerTag: [`${LEVEL_DATA}.PrimaryLevelData#loadedPlayerTag`, `${LEVEL_DATA}.LevelData#loadedPlayerTag`],
  storageSource: [`${SERVER}#storageSource`],
  saveDataTag: [`${STORAGE}$LevelStorageAccess#saveDataTag(${ANY})`],
  saveAllChunks: [`${SERVER}#saveAllChunks(boolean,boolean,boolean)`],
  registryAccess: [`${SERVER}#registryAccess()`],
  getPlayerList: [`${SERVER}#getPlayerList()`],
  getPlayerByName: [`${PLAYER_LIST}#getPlayerByName(java.lang.String)`],
  getPlayers: [`${PLAYER_LIST}#getPlayers()`],
  getPlayerCount: [`${PLAYER_LIST}#getPlayerCount()`],
  getViewDistance: [`${PLAYER_LIST}#getViewDistance()`],
  setViewDistance: [`${PLAYER_LIST}#setViewDistance(int)`],
  getSimulationDistance: [`${PLAYER_LIST}#getSimulationDistance()`],
  setSimulationDistance: [`${PLAYER_LIST}#setSimulationDistance(int)`],
  maxPlayers: [`${PLAYER_LIST}#maxPlayers`],
  getMaxPlayers: [`${SERVER}#getMaxPlayers()`],
  playerData: [`${GAME}.client.server.IntegratedPlayerList#playerData`],
  save: [`${PLAYER_LIST}#save(${PLAYER})`],
  remove: [`${PLAYER_LIST}#remove(${PLAYER})`],
  isOp: [`${PLAYER_LIST}#isOp(${PROFILE})`, `${PLAYER_LIST}#isOp(${PERSON})`],
  op: [`${PLAYER_LIST}#op(${PROFILE})`, `${PLAYER_LIST}#op(${PERSON})`],
  deop: [`${PLAYER_LIST}#deop(${PROFILE})`, `${PLAYER_LIST}#deop(${PERSON})`],
  getSingleplayerProfile: [`${SERVER}#getSingleplayerProfile()`],
  setSingleplayerProfile: [`${SERVER}#setSingleplayerProfile(${PROFILE})`],
  getSingleplayerName: [`${SERVER}#getSingleplayerName()`],
  setSingleplayerName: [`${SERVER}#setSingleplayerName(java.lang.String)`],
  setUsesAuthentication: [`${SERVER}#setUsesAuthentication(boolean)`],
  isPublished: [`${SERVER}#isPublished()`],
  publishServer: [`${SERVER}#publishServer(${GAME}.world.level.GameType,boolean,int)`, `${SERVER}#publishServer(${SERVER}$MultiplayerScope,boolean,int)`],
  halt: [`${SERVER}#halt(boolean)`],
  setPvpAllowed: [`${SERVER}#setPvpAllowed(boolean)`],
  setFlightAllowed: [`${SERVER}#setFlightAllowed(boolean)`],
  allowFlight: [`${SERVER}#allowFlight()`],
  setPlayerIdleTimeout: [`${SERVER}#setPlayerIdleTimeout(int)`],
  isSpawningMonsters: [`${SERVER}#isSpawningMonsters()`],
  isSpawningAnimals: [`${SERVER}#isSpawningAnimals()`],
  getAllLevels: [`${SERVER}#getAllLevels()`],
  setSpawnSettings: [`${LEVEL}#setSpawnSettings(boolean,boolean)`, `${LEVEL}#setSpawnSettings(boolean)`],
  getAverageTickTime: [`${SERVER}#getAverageTickTime()`],
  getAverageTickTimeNanos: [`${SERVER}#getAverageTickTimeNanos()`],
  tickTimes: [`${SERVER}#tickTimes`, `${SERVER}#tickTimesNanos`],
  getTickCount: [`${SERVER}#getTickCount()`],
  backgroundExecutor: [`${GAME}.Util#backgroundExecutor()`, `${GAME}.util.Util#backgroundExecutor()`],
  getConnection: [`${MINECRAFT}#getConnection()`, `${SERVER}#getConnection()`, `${GAME}.client.multiplayer.ClientPacketListener#getConnection()`, `${GAME}.client.multiplayer.ClientCommonPacketListenerImpl#getConnection()`, `${GAME}.network.PacketListener#getConnection()`],
  isConnected: [`${CONNECTION}#isConnected()`],
  startMemoryChannel: [`${GAME}.server.network.ServerConnectionListener#startMemoryChannel()`],
  connectToLocalServer: [`${CONNECTION}#connectToLocalServer(java.net.SocketAddress)`],
  initiateServerboundPlayConnection: [`${CONNECTION}#initiateServerboundPlayConnection(${ANY})`],
  setListener: [`${CONNECTION}#setListener(${GAME}.network.PacketListener)`],
  send: [`${CONNECTION}#send(${GAME}.network.protocol.Packet)`],
  getGameProfile: [`${GAME}.world.entity.player.Player#getGameProfile()`],
  connection: [`${PLAYER}#connection`],
  disconnect: LISTENERS.map((listener) => `${listener}#disconnect(${COMPONENT})`),
  sendSystemMessage: [PLAYER, `${GAME}.commands.CommandSource`].flatMap((owner) => [
    `${owner}#sendSystemMessage(${COMPONENT})`, `${owner}#sendMessage(${COMPONENT},java.util.UUID)`, `${owner}#sendMessage(${COMPONENT})`
  ]),
  resetLastActionTime: [`${PLAYER}#resetLastActionTime()`],
  literal: [`${COMPONENT}#literal(java.lang.String)`],
  tickCount: [`${ENTITY}#tickCount`],
  isSwinging: [`${LIVING}#swinging`, `${LIVING}#isSwinging()`],
  getLastHurtMobTimestamp: [`${LIVING}#getLastHurtMobTimestamp()`],
  getLastHurtByMobTimestamp: [`${LIVING}#getLastHurtByMobTimestamp()`],
  isUsingItem: [`${LIVING}#isUsingItem()`],
  isSpectator: [`${ENTITY}#isSpectator()`],
  x: [`${ENTITY}#getX()`, `${ENTITY}#x`],
  z: [`${ENTITY}#getZ()`, `${ENTITY}#z`],
  getChunkSource: [`${GAME}.server.level.ServerLevel#getChunkSource()`],
  getWorldBorder: [`${LEVEL}#getWorldBorder()`, `${GAME}.server.level.ServerLevel#getWorldBorder()`, `${GAME}.world.level.CollisionGetter#getWorldBorder()`, `${GAME}.world.level.LevelReader#getWorldBorder()`],
  getMinX: [`${BORDER}#getMinX()`],
  getMinZ: [`${BORDER}#getMinZ()`],
  getMaxX: [`${BORDER}#getMaxX()`],
  getMaxZ: [`${BORDER}#getMaxZ()`],
  NOISE: CHUNK_STATUSES.map((status) => `${status}#NOISE`),
  getChunkFutureMainThread: CHUNK_STATUSES.map((status) => `${GAME}.server.level.ServerChunkCache#getChunkFutureMainThread(int,int,${status},boolean)`)
}

export const GAME_TYPES: Record<string, string[]> = {
  Minecraft: [MINECRAFT],
  DedicatedServer: [`${GAME}.server.dedicated.DedicatedServer`],
  TitleScreen: [`${SCREENS}.TitleScreen`],
  ConnectScreen: [`${SCREENS}.ConnectScreen`],
  DisconnectedScreen: [`${SCREENS}.DisconnectedScreen`],
  LevelLoadingScreen: [`${SCREENS}.LevelLoadingScreen`],
  MessageScreen: [`${SCREENS}.GenericDirtMessageScreen`, `${SCREENS}.GenericMessageScreen`],
  SelectWorldScreen: [`${SCREENS}.worldselection.SelectWorldScreen`],
  CreateWorldScreen: [`${SCREENS}.worldselection.CreateWorldScreen`],
  ServerAddress: ADDRESSES,
  Component: [COMPONENT],
  TextComponent: [`${GAME}.network.chat.TextComponent`],
  Connection: [CONNECTION],
  ConnectionProtocol: [`${GAME}.network.ConnectionProtocol`],
  ClientHandshakePacketListenerImpl: [`${GAME}.client.multiplayer.ClientHandshakePacketListenerImpl`],
  ClientIntentionPacket: [`${GAME}.network.protocol.handshake.ClientIntentionPacket`],
  ServerboundHelloPacket: [`${GAME}.network.protocol.login.ServerboundHelloPacket`],
  ClientShutdownWatchdog: [WATCHDOG],
  Util: [`${GAME}.Util`, `${GAME}.util.Util`],
  LivingEntity: [LIVING],
  ServerPlayer: [PLAYER],
  ServerLevel: [`${GAME}.server.level.ServerLevel`],
  ServerChunkCache: [`${GAME}.server.level.ServerChunkCache`],
  ChunkStatus: CHUNK_STATUSES
}

/** Without any of them the world cannot be opened. */
export const ESSENTIAL_PARTS = [
  'getInstance', 'getSingleplayerServer', 'player', 'isRunning', 'getLevelName', 'getPlayerList', 'getPlayerByName',
  'setUsesAuthentication', 'isPublished', 'publishServer', 'halt', 'getGameProfile', 'connection', 'disconnect'
]
