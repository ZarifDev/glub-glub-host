import { MS_PER_MINUTE } from './initial-states'

const TOGGLE = ['true', 'false']
const MAX_JAVA_INTEGER = 2_147_483_647
const DAY_MINUTES = 24 * 60
/** What the game takes for off, or for no limit. */
export const DISABLED_PROPERTY = '-1'

interface Rule {
  /** In use until the group or the host's own file says otherwise. */
  initial: string
  values?: string[]
  min?: number
  max?: number
  /** Where the app's value is not the game's, one left in the file is the game's own and not a choice. */
  isInitialOfApp?: boolean
}

/** What the group may choose, by the name each has in server.properties. */
const RULES = {
  'max-players': { initial: '20', min: 1, max: 1000 },
  'force-gamemode': { initial: 'false', values: TOGGLE },
  // On in LAN, where the game has it so: one value has to be true for both.
  'allow-flight': { initial: 'true', values: TOGGLE, isInitialOfApp: true },
  'enable-command-block': { initial: 'false', values: TOGGLE },
  'allow-nether': { initial: 'true', values: TOGGLE },
  'spawn-monsters': { initial: 'true', values: TOGGLE },
  'spawn-animals': { initial: 'true', values: TOGGLE },
  'spawn-npcs': { initial: 'true', values: TOGGLE },
  'spawn-protection': { initial: '16', min: 0, max: 1000 },
  'player-idle-timeout': { initial: '0', min: 0, max: DAY_MINUTES },
  'entity-broadcast-range-percentage': { initial: '100', min: 10, max: 1000 },
  // Even a loopback connection can carry a remote player through the bridge.
  'network-compression-threshold': { initial: '256', min: -1, max: MAX_JAVA_INTEGER },
  // Map files are written off the game's thread, so saving does not freeze it.
  'sync-chunk-writes': { initial: 'false', values: TOGGLE, isInitialOfApp: true },
  // The game ends a server stuck for this long, cutting its save short. Its usual minute is less than a busy hard
  // disk may take to read the map.
  'max-tick-time': { initial: String(5 * MS_PER_MINUTE), min: -1, max: MAX_JAVA_INTEGER, isInitialOfApp: true }
} satisfies Record<string, Rule>

export type DedicatedProperty = keyof typeof RULES
export type DedicatedProperties = Record<DedicatedProperty, string>

const DEDICATED_PROPERTIES = Object.keys(RULES) as DedicatedProperty[]

const ruleOf = (name: DedicatedProperty): Rule => RULES[name]

/** The choice is written by whoever can push to the group, so only values the game takes get through. */
function isAllowed(name: DedicatedProperty, value: unknown): value is string {
  if (typeof value !== 'string') return false
  const { values, min = 0, max = 0 } = ruleOf(name)
  return values ? values.includes(value) : /^-?\d+$/.test(value) && Number(value) >= min && Number(value) <= max
}

/** The group's choice, or what the host's file already has, or the initial value. */
export function resolveDedicatedProperties(chosen: Partial<DedicatedProperties> | undefined, readFromFile: (name: DedicatedProperty) => string | undefined): DedicatedProperties {
  const resolve = (name: DedicatedProperty): string => {
    if (isAllowed(name, chosen?.[name])) return chosen[name]!
    const { initial, isInitialOfApp } = ruleOf(name)
    const saved = isInitialOfApp ? undefined : readFromFile(name)
    // Compression off was left by older mods and versions, never chosen here.
    const isUsable = isAllowed(name, saved) && saved !== DISABLED_PROPERTY
    return isUsable ? saved : initial
  }
  return Object.fromEntries(DEDICATED_PROPERTIES.map((name) => [name, resolve(name)])) as DedicatedProperties
}

/** What LAN can take without the game having its own choice for it. The rest only exists in a dedicated server. */
const LAN_RULES = ['allow-flight', 'player-idle-timeout', 'spawn-monsters', 'spawn-animals'] satisfies DedicatedProperty[]

/** Empty where nobody chose, so LAN stays as the game makes it. */
export const chosenLanRules = (chosen: Partial<DedicatedProperties> | undefined): string[] =>
  LAN_RULES.map((name) => (isAllowed(name, chosen?.[name]) ? chosen[name]! : ''))
