import { expect, it } from 'vitest'
import { parseAuthorNames, parseIntermediary, parsePlayersNames, parseSearge, teachGame } from './game-names'
import { ESSENTIAL_PARTS, GAME_PARTS } from './game-parts'
import { OLD_GAME_PARTS } from './old-game-parts'

const PRIMITIVES: Record<string, string> = { boolean: 'Z', int: 'I', double: 'D' }
const listed = Object.entries(GAME_PARTS)
const partOf = (asked: string) => {
  const [owner, member] = GAME_PARTS[asked][0].split('#')
  const [name, takes] = member.split('(')
  return { owner, name, takes: takes?.slice(0, -1).split(',').filter((type) => type && type !== '*') }
}
const owners = [...new Set(listed.map(([asked]) => partOf(asked).owner))]
const shortOf = (type: string): string => (owners.includes(type) ? `c${owners.indexOf(type)}` : type)

/** The three lists as they are published, for a game that has every part. In it many methods share one short name. */
function publish(missing: string[] = []) {
  const authors = ['# mappings'], tiny = ['tiny\t2\t0\tofficial\tintermediary'], searge = ['tsrg2 left right']
  for (const owner of owners) {
    authors.push(`${owner} -> ${shortOf(owner)}:`)
    tiny.push(`c\t${shortOf(owner)}\tnet/minecraft/class_${owners.indexOf(owner)}`)
    searge.push(`${shortOf(owner)} net/minecraft/src/C_${owners.indexOf(owner)}_`)
    const sameKind = new Map<string, number>()
    listed.forEach(([asked], index) => {
      const { owner: own, name, takes } = partOf(asked)
      if (own !== owner || missing.includes(asked)) return
      if (!takes) {
        authors.push(`    int ${name} -> f${index}`)
        tiny.push(`\tf\tI\tf${index}\tfield_${index}`)
        searge.push(`\tf${index} f_${index}_`)
        return
      }
      const descriptor = `(${takes.map((type) => PRIMITIVES[type] ?? `L${shortOf(type).replaceAll('.', '/')};`).join('')})V`
      const same = (sameKind.get(descriptor) ?? 0) + 1
      sameKind.set(descriptor, same)
      const short = 'a'.repeat(same)
      authors.push(`    1:2:void ${name}(${takes.join(',')}) -> ${short}`)
      tiny.push(`\tm\t${descriptor}\t${short}\tmethod_${index}`)
      searge.push(`\t${short} ${descriptor} m_${index}_`, '\t\t0 o p_1_')
    })
  }
  return { authors: parseAuthorNames(authors.join('\r\n')), intermediary: parseIntermediary(tiny.join('\n')), searge: parseSearge(searge.join('\n')) }
}

const namesIn = (line: string | undefined): Map<string, string> => new Map(line!.split('\t').slice(1).map((part) => part.split('=') as [string, string]))

it('finds each part under the name the loader gives it', () => {
  const { authors, intermediary, searge } = publish()
  const fabric = namesIn(teachGame({ authors, runtime: intermediary, mayRestoreAuthorNames: false }))
  listed.forEach(([asked], index) => expect(fabric.get(asked)).toContain(partOf(asked).takes ? `#method_${index}(` : `#field_${index}`))
  expect(fabric.get('Minecraft')).toBe(':net.minecraft.class_0')
  const forge = namesIn(teachGame({ authors, runtime: searge, mayRestoreAuthorNames: true }))
  const server = 'net.minecraft.server.MinecraftServer'
  expect(forge.get('isPublished')).toBe(`${server}#m_${Object.keys(GAME_PARTS).indexOf('isPublished')}_()|${server}#isPublished()`)
})

it('tells apart, by whose they are and what they take, the parts of a game that keeps its short names', () => {
  const { authors } = publish()
  const names = namesIn(teachGame({ authors, mayRestoreAuthorNames: false }))
  expect(names.get('halt')).not.toBe(names.get('setUsesAuthentication'))
  expect(names.get('getPlayerByName')).toBe(`${shortOf('net.minecraft.server.players.PlayerList')}#a(java.lang.String)`)
})

it('uses the names as they are in a game that ships with them', () => {
  expect(namesIn(teachGame({ mayRestoreAuthorNames: true })).get('isPublished')).toBe('net.minecraft.server.MinecraftServer#isPublished()')
})

it('goes without what the game lacks, unless the world cannot open without it', () => {
  const lacking = publish(['setPvpAllowed'])
  expect(namesIn(teachGame({ authors: lacking.authors, runtime: lacking.intermediary, mayRestoreAuthorNames: false })).get('setPvpAllowed')).toBe('')
  const closed = publish(['halt'])
  expect(teachGame({ authors: closed.authors, runtime: closed.intermediary, mayRestoreAuthorNames: false })).toBeUndefined()
})

it.each(['by line', 'by path'])('reads the players list of the oldest games, %s', (shape) => {
  const numbers = [...ESSENTIAL_PARTS, 'openWorld'].filter((part) => OLD_GAME_PARTS[part]).map((part) => OLD_GAME_PARTS[part][0])
  const isField = (number: string): boolean => number.startsWith('field')
  const list = shape === 'by line'
    ? ['bib net/minecraft/client/Minecraft', ...numbers.map((number, index) => (isField(number) ? `\tf${index} ${number}` : `\ta${index} (Lbib;[I)V ${number}`))]
    : ['PK: . net/minecraft/src', 'CL: bib net/minecraft/client/Minecraft', ...numbers.map((number, index) => (isField(number) ? `FD: bib/f${index} net/minecraft/client/Minecraft/${number}` : `MD: bib/a${index} (Lbib;[I)V net/minecraft/client/Minecraft/${number} (Lnet/minecraft/client/Minecraft;[I)V`))]
  const authors = parsePlayersNames(list.join('\n'))
  const halt = OLD_GAME_PARTS['halt'][0]
  expect(namesIn(teachGame({ authors, mayRestoreAuthorNames: false, isOld: true })).get('halt')).toBe(`bib#a${numbers.indexOf(halt)}(bib,int[])`)
  expect(namesIn(teachGame({ authors, mayRestoreAuthorNames: true, isOld: true })).get('halt')).toBe(`net.minecraft.client.Minecraft#${halt}(net.minecraft.client.Minecraft,int[])`)
})
