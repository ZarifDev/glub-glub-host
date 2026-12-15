import type { ServerOptions } from '../../../shared/contract'

export const LAN_SCRIPT_PATH = ['kubejs', 'server_scripts', 'glub_glub_lan.js']
export const LAN_CONFIG_PATH = ['kubejs', 'config', 'glub_glub_lan.json']

/** What the script reads from LAN_CONFIG_PATH. */
export interface LanConfig {
  levelName: string
  port: number
  isOnlineMode: boolean
  options?: ServerOptions
  commands: { id: number; at: number; line: string }[]
}

/**
 * Runs inside the game through KubeJS: opens the group's world to LAN and obeys the commands the app would
 * type into a server, most of which the integrated server does not have. The names are KubeJS's, which renames
 * some of Minecraft's: isDedicatedServer, for one, does not exist under that name.
 */
export const LAN_SCRIPT = `const CONFIG_FILE = '${LAN_CONFIG_PATH.join('/')}'
const COMMAND_CHECK_TICKS = 10
const GameProfile = Java.loadClass('com.mojang.authlib.GameProfile')
const UUIDUtil = Java.loadClass('net.minecraft.core.UUIDUtil')
const Minecraft = Java.loadClass('net.minecraft.client.Minecraft')
const WRONG_IDENTITY = 'Glub Glub: a LAN falhou, use Abrir servidor'
const WRONG_WORLD = 'Glub Glub: essa é uma cópia, abra o mundo do grupo'
const NOT_SHARED = 'Glub Glub: a rede não abriu, reinicie o jogo'
// A command written before the world was loaded belongs to an earlier one.
const loadedAt = Date.now()
let ticks = 0
let lastCommandId = 0
let hasTriedToShare = false
// The app turns saving back on; this covers one that was closed halfway through a copy.
const SAVES_OFF_LIMIT_MS = 600000
let savesOffAt = 0

const readConfig = () => JsonIO.read(CONFIG_FILE)
// A boolean read from the file is a Java object, which no Minecraft method takes.
const flag = value => String(value) === 'true'
const say = word => console.info('[glub-glub-lan] ' + word)
const attempt = action => {
  try {
    action()
  } catch (error) {
    console.error('[glub-glub-lan] ' + error)
  }
}
const isGroupWorld = (server, config) => config && server.getWorldData().getLevelName() == config.levelName

const run = (server, line) => {
  let words = String(line).split(' ')
  if (words[0] === 'kick') {
    let player = server.getPlayer(words[1])
    if (player) player.kick(words.slice(2).join(' '))
  }
  if (words[0] === 'save-off' || words[0] === 'save-on') {
    savesOffAt = words[0] === 'save-off' ? Date.now() : 0
    server.getAllLevels().forEach(level => { level.noSave = words[0] === 'save-off' })
  }
  if (words[0] === 'save-all') {
    let isFlush = words[1] === 'flush'
    server.saveEverything(true, isFlush, true)
    if (isFlush) say('saved')
  }
  if (words[0] === 'stop') server.halt(false)
  if (words[0] === 'wrong-world') {
    let host = server.getPlayer(server.getSingleplayerProfile().getName())
    if (host) host.kick(WRONG_WORLD)
    server.halt(false)
  }
}

// The id a server without accounts gives the name the game uses.
const nickUuid = name => UUIDUtil.createOfflinePlayerUUID(name)

// The host plays as their nick, as on the server, so whatever any mod keeps per player is the same there.
ServerEvents.loaded(event => {
  let server = event.server
  let config = readConfig()
  if (!isGroupWorld(server, config) || config.isOnlineMode) return
  attempt(() => {
    let account = server.getSingleplayerProfile()
    let identity = new GameProfile(nickUuid(account.getName()), account.getName())
    attempt(() => identity.getProperties().putAll(account.getProperties()))
    server.setSingleplayerProfile(identity)
  })
})

const share = (server, config) => {
  let host = server.getPlayer(server.getSingleplayerProfile().getName())
  // Publishing reads the character on screen, which only exists some time after the host joins.
  if (!host || !Minecraft.getInstance().player) return
  hasTriedToShare = true
  // Under the account's identity the host would play, and save, an empty character.
  let profile = host.getGameProfile()
  if (!flag(config.isOnlineMode) && String(profile.getId()) !== String(nickUuid(profile.getName()))) return host.kick(WRONG_IDENTITY)
  // Not attempted: shared while still asking for accounts, friends would be refused or start empty.
  server.setUsesAuthentication(flag(config.isOnlineMode))
  attempt(() => server.getPlayerList().op(profile))
  if (config.options) {
    attempt(() => server.runCommandSilent('difficulty ' + config.options.difficulty))
    attempt(() => server.setPvpAllowed(flag(config.options.isPvpAllowed)))
  }
  if (server.publishServer(null, false, config.port)) return say('open')
  say('failed')
  host.tell(NOT_SHARED)
}

ServerEvents.tick(event => {
  if (++ticks % COMMAND_CHECK_TICKS !== 0) return
  let server = event.server
  if (savesOffAt && Date.now() - savesOffAt > SAVES_OFF_LIMIT_MS) run(server, 'save-on')
  let config = readConfig()
  if (!isGroupWorld(server, config)) return
  if (!hasTriedToShare && !server.isPublished()) {
    try {
      share(server, config)
    } catch (error) {
      hasTriedToShare = true
      say('failed')
      console.error('[glub-glub-lan] ' + error)
    }
  }
  config.commands.forEach(command => {
    if (command.id <= lastCommandId || command.at < loadedAt) return
    lastCommandId = command.id
    attempt(() => run(server, command.line))
  })
})
`
