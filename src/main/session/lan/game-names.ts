import { ESSENTIAL_PARTS, GAME_PARTS, GAME_TYPES } from './game-parts'
import { OLD_GAME_PARTS, OLD_GAME_TYPES } from './old-game-parts'

interface NamedMethod {
  name: string
  takes: string[]
  short: string
}
interface NamedClass {
  short: string
  fields: Map<string, string>
  methods: NamedMethod[]
}
export type AuthorNames = Map<string, NamedClass>
/** By the short name of the class, then by the short name of the field, or of the method followed by what it takes. */
export type RuntimeNames = Map<string, { name: string; members: Map<string, string> }>

const ANY_ARGUMENTS = '*'
/** They had another way to open the world to others. */
const OLD_ESSENTIAL_PARTS = ESSENTIAL_PARTS.filter((part) => part !== 'publishServer')

/** The list Mojang publishes for each version, from its own names to the short ones the game ships with. */
export function parseAuthorNames(text: string): AuthorNames {
  const classes: AuthorNames = new Map()
  let current: NamedClass | undefined
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('#')) continue
    const type = /^(\S+) -> (\S+):$/.exec(line)
    if (type) {
      current = { short: type[2], fields: new Map(), methods: [] }
      classes.set(type[1], current)
      continue
    }
    const member = /^\s+(?:\d+:\d+:)?\S+ ([^\s(]+)(?:\(([^)]*)\))? -> (\S+)$/.exec(line)
    if (!member || !current) continue
    const [, name, takes, short] = member
    if (takes === undefined) current.fields.set(name, short)
    else current.methods.push({ name, takes: takes ? takes.split(',') : [], short })
  }
  return classes
}

const slashed = (name: string): string => name.replaceAll('.', '/')
const dotted = (name: string): string => name.replaceAll('/', '.')
/** Without what the method answers, which never tells two apart in the same class here. */
const methodKey = (short: string, descriptor: string): string => short + descriptor.slice(0, descriptor.indexOf(')') + 1)

/** Fabric's list, which Quilt also uses: tiny v2, from the short names to its own. */
export function parseIntermediary(text: string): RuntimeNames {
  const classes: RuntimeNames = new Map()
  let members = new Map<string, string>()
  for (const line of text.split(/\r?\n/)) {
    const [first, ...rest] = line.split('\t')
    if (first === 'c') {
      members = new Map()
      classes.set(rest[0], { name: dotted(rest[1]), members })
    } else if (first === '' && rest[0] === 'f') members.set(rest[2], rest[3])
    else if (first === '' && rest[0] === 'm') members.set(methodKey(rest[2], rest[1]), rest[3])
  }
  return classes
}

/** Forge's list, in either of the two shapes it has had. */
export function parseSearge(text: string): RuntimeNames {
  const classes: RuntimeNames = new Map()
  let members = new Map<string, string>()
  for (const line of text.split(/\r?\n/)) {
    if (!line || line.startsWith('tsrg2') || line.startsWith('\t\t')) continue
    const parts = line.trim().split(' ')
    if (!line.startsWith('\t')) {
      members = new Map()
      classes.set(parts[0], { name: dotted(parts[1]), members })
    } else if (parts[1].startsWith('(')) members.set(methodKey(parts[0], parts[1]), parts[2])
    else members.set(parts[0], parts[1])
  }
  return classes
}

const TYPE_LETTERS: Record<string, string> = { Z: 'boolean', I: 'int', J: 'long', F: 'float', D: 'double', B: 'byte', C: 'char', S: 'short' }

/** What a method takes, out of a descriptor such as (ILfoo/Bar;[J)V. */
function readTakes(descriptor: string, nameOf: (short: string) => string): string[] {
  const taken = descriptor.slice(1, descriptor.indexOf(')')).match(/\[*(?:L[^;]+;|[A-Z])/g) ?? []
  return taken.map((type) => {
    const element = type.replace(/^\[+/, '')
    return (TYPE_LETTERS[element] ?? nameOf(element.slice(1, -1))) + '[]'.repeat(type.length - element.length)
  })
}

/** The players' list for games with no names of their authors: it stands for them, with a number for each member. */
export function parsePlayersNames(text: string): AuthorNames {
  const rows = readPlayersList(text)
  const nameOf = (short: string): string => dotted(rows.get(short)?.name ?? short)
  return new Map([...rows].map(([short, { name, fields, methods }]) => [
    dotted(name),
    { short: dotted(short), fields: new Map(fields), methods: methods.map(([shortName, descriptor, number]) => ({ name: number, takes: readTakes(descriptor, nameOf), short: shortName })) }
  ]))
}

interface ListedClass {
  name: string
  fields: [string, string][]
  methods: [string, string, string][]
}

/** By line, with a tab for each member, or in the older shape, where each line says it all. */
function readPlayersList(text: string): Map<string, ListedClass> {
  const classes = new Map<string, ListedClass>()
  const splitMember = (path: string): [string, string] => [path.slice(0, path.lastIndexOf('/')), path.slice(path.lastIndexOf('/') + 1)]
  let current: ListedClass | undefined
  for (const line of text.split(/\r?\n/)) {
    const [kind, first, second, third] = line.trim().split(' ')
    if (!kind || kind === 'PK:' || line.startsWith('\t\t')) continue
    if (kind === 'CL:') classes.set(first, { name: second, fields: [], methods: [] })
    else if (kind === 'FD:') {
      const [owner, short] = splitMember(first)
      classes.get(owner)?.fields.push([splitMember(second)[1], short])
    } else if (kind === 'MD:') {
      const [owner, short] = splitMember(first)
      classes.get(owner)?.methods.push([short, second, splitMember(third)[1]])
    } else if (!line.startsWith('\t')) {
      current = { name: first, fields: [], methods: [] }
      classes.set(kind, current)
    } else if (second) current?.methods.push([kind, first, second])
    else current?.fields.push([first, kind])
  }
  return classes
}

const PRIMITIVES: Record<string, string> = { boolean: 'Z', int: 'I', long: 'J', float: 'F', double: 'D', byte: 'B', char: 'C', short: 'S' }

/** What the running game goes by: how it calls each class and each member the authors named. */
interface Dialect {
  type(author: string): string
  field(owner: NamedClass, short: string): string | undefined
  method(owner: NamedClass, method: NamedMethod): string | undefined
}

/** A game that ships shortened and stays so, as the one without a loader does. */
const shortDialect = (authors: AuthorNames): Dialect => ({
  type: (author) => authors.get(author)?.short ?? author,
  field: (_owner, short) => short,
  method: (_owner, { short }) => short
})

/** In later versions Forge leaves its place for the class empty, and the authors' name is the one used. */
const UNNAMED_CLASS = /^net\.minecraft\.src\.C_/

const renamedDialect = (authors: AuthorNames, runtime: RuntimeNames): Dialect => {
  const describe = (type: string): string => {
    const element = type.replace(/(\[\])+$/, '')
    return '['.repeat((type.length - element.length) / 2) + (PRIMITIVES[element] ?? `L${slashed(authors.get(element)?.short ?? element)};`)
  }
  const membersOf = (owner: NamedClass): Map<string, string> | undefined => runtime.get(slashed(owner.short))?.members
  return {
    type(author) {
      const short = authors.get(author)?.short
      const name = short && runtime.get(slashed(short))?.name
      return !name || UNNAMED_CLASS.test(name) ? author : name
    },
    field: (owner, short) => membersOf(owner)?.get(short),
    method: (owner, { short, takes }) => membersOf(owner)?.get(`${short}(${takes.map(describe).join('')})`)
  }
}

/** The authors' names as they are, in what they shortened. */
const authorDialect = (authors: AuthorNames): Dialect => {
  const nameOf = new Map([...authors.values()].flatMap((owner) => owner.methods.map((method) => [method, method.name] as const)))
  const fieldOf = (owner: NamedClass, short: string): string | undefined => [...owner.fields].find(([, other]) => other === short)?.[0]
  return { type: (author) => author, field: fieldOf, method: (_owner, method) => nameOf.get(method) }
}

const splitPart = (part: string): { owner: string; name: string; takes?: string } => {
  const [owner, member] = part.split('#')
  const [name, takes] = member.split('(')
  return { owner, name, takes: takes?.slice(0, -1) }
}

function translate(part: string, authors: AuthorNames, dialect: Dialect): string[] {
  const { owner, name, takes } = splitPart(part)
  const type = authors.get(owner)
  if (!type) return []
  if (takes === undefined) {
    const short = type.fields.get(name)
    const known = short && dialect.field(type, short)
    return known ? [`${dialect.type(owner)}#${known}`] : []
  }
  return type.methods
    .filter((method) => method.name === name && (takes === ANY_ARGUMENTS || method.takes.join(',') === takes))
    .flatMap((method) => {
      const known = dialect.method(type, method)
      return known ? [`${dialect.type(owner)}#${known}(${method.takes.map((taken) => translateType(taken, dialect)).join(',')})`] : []
    })
}

/** A number is found in every class that has the part, being its own there or only inherited. */
function translateNumber(number: string, authors: AuthorNames, dialect: Dialect): string[] {
  return [...authors].flatMap(([owner, type]) => {
    const isThere = type.fields.has(number) || type.methods.some((method) => method.name === number)
    return isThere ? translate(`${owner}#${number}${type.fields.has(number) ? '' : `(${ANY_ARGUMENTS})`}`, authors, dialect) : []
  })
}

function translateType(type: string, dialect: Dialect): string {
  const element = type.replace(/(\[\])+$/, '')
  return dialect.type(element) + type.slice(element.length)
}

export interface NameSources {
  /** None when the game ships with its authors' names. */
  authors?: AuthorNames
  /** What the loader renames them to. */
  runtime?: RuntimeNames
  /** Whether the game may run under the authors' names although it ships shortened, as Forge's later ones do. */
  mayRestoreAuthorNames: boolean
  /** The authors are the players: the game came before the others published any name. */
  isOld?: boolean
}

/** The line that teaches the agent this game, or undefined when the world cannot be opened in it. */
export function teachGame({ authors, runtime, mayRestoreAuthorNames, isOld }: NameSources): string | undefined {
  const dialects = !authors
    ? []
    : [...(runtime ? [renamedDialect(authors, runtime)] : mayRestoreAuthorNames ? [] : [shortDialect(authors)]), ...(mayRestoreAuthorNames ? [authorDialect(authors)] : [])]
  const namesOf = (asked: string): string[] => {
    if (!authors) return GAME_PARTS[asked] ?? []
    const parts = (isOld ? OLD_GAME_PARTS : GAME_PARTS)[asked] ?? []
    return dialects.flatMap((dialect) => parts.flatMap((part) => (isOld ? translateNumber : translate)(part, authors, dialect)))
  }
  const line = ['names']
  for (const asked of new Set([...Object.keys(GAME_PARTS), ...Object.keys(OLD_GAME_PARTS)])) {
    const names = namesOf(asked)
    if (names.length === 0 && (isOld ? OLD_ESSENTIAL_PARTS : ESSENTIAL_PARTS).includes(asked)) return undefined
    // An empty one tells the agent this version has no such part.
    line.push(`${asked}=${[...new Set(names)].join('|')}`)
  }
  for (const [asked, types] of Object.entries(isOld ? OLD_GAME_TYPES : GAME_TYPES)) {
    const names = authors ? types.filter((type) => authors.has(type)).flatMap((type) => dialects.map((dialect) => dialect.type(type))) : types
    line.push(`${asked}=:${[...new Set(names)].join('|')}`)
  }
  return line.join('\t')
}
