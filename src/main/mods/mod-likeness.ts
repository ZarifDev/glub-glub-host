import { listFileEntries } from './zip-entry'

// Someone's own version of a mod keeps most of it and adds to it. Mods that only share a library stay far below.
const SAME_MOD_SHARE = 0.4
// With fewer, a couple of common names would already look like a lot.
const MIN_CLASSES = 10

/** The classes of a jar without their first folder, which is the author's and changes from one to another. */
type Classes = Set<string>
/** What was read of each jar. Tens of megabytes for a large pack, so it goes with whoever is comparing. */
export type KnownClasses = Map<string, Classes>

async function readClasses(path: string, knownClasses: KnownClasses): Promise<Classes> {
  const known = knownClasses.get(path)
  if (known) return known
  const names = [...((await listFileEntries(path))?.keys() ?? [])].filter((name) => name.endsWith('.class'))
  const classes = new Set(names.map((name) => name.slice(name.indexOf('/') + 1)))
  knownClasses.set(path, classes)
  return classes
}

/** Whether both are made of the same code, as a mod and somebody's continuation of it are under different ids. */
export async function areSameMod(path: string, otherPath: string, known: KnownClasses = new Map()): Promise<boolean> {
  const [one, other] = await Promise.all([readClasses(path, known), readClasses(otherPath, known)])
  if (Math.min(one.size, other.size) < MIN_CLASSES) return false
  const enough = Math.max(one.size, other.size) * SAME_MOD_SHARE
  if (Math.min(one.size, other.size) < enough) return false
  let shared = 0
  for (const name of one) if (other.has(name)) shared++
  return shared >= enough
}
