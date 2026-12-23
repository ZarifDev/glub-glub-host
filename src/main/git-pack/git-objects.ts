import { createHash } from 'node:crypto'

const FILE_MODE = '100644'
const FOLDER_MODE = '40000'
const MS_PER_SECOND = 1_000

export interface GitObject {
  sha: string
  content: Buffer
}

export function hashObject(type: 'commit' | 'tree' | 'blob', content: Buffer): string {
  return createHash('sha1').update(`${type} ${content.length}\0`).update(content).digest('hex')
}

interface TreeEntry {
  name: string
  mode: string
  sha: string
}

// Git sorts a folder as if its name ended in a slash.
const sortKey = ({ name, mode }: TreeEntry): Buffer => Buffer.from(mode === FOLDER_MODE ? `${name}/` : name)

function encodeTree(entries: TreeEntry[]): GitObject {
  const sorted = [...entries].sort((first, second) => sortKey(first).compare(sortKey(second)))
  const content = Buffer.concat(sorted.flatMap(({ name, mode, sha }) => [Buffer.from(`${mode} ${name}\0`), Buffer.from(sha, 'hex')]))
  return { sha: hashObject('tree', content), content }
}

/** Every folder of a version, the root last. */
export function buildTrees(shas: Map<string, string>): GitObject[] {
  const trees: GitObject[] = []
  const build = (files: [string[], string][]): GitObject => {
    const folders = new Map<string, [string[], string][]>()
    const entries: TreeEntry[] = []
    for (const [[name, ...rest], sha] of files) {
      if (rest.length === 0) {
        entries.push({ name, mode: FILE_MODE, sha })
        continue
      }
      const children = folders.get(name) ?? []
      children.push([rest, sha])
      folders.set(name, children)
    }
    for (const [name, children] of folders) entries.push({ name, mode: FOLDER_MODE, sha: build(children).sha })
    const tree = encodeTree(entries)
    trees.push(tree)
    return tree
  }
  build([...shas].map(([path, sha]) => [path.split('/'), sha]))
  return trees
}

export interface CommitDetails {
  treeSha: string
  message: string
  author: { name: string; email: string; date: Date }
}

/** Without a parent, so replaced worlds stay out of the history. */
export function encodeCommit({ treeSha, message, author }: CommitDetails): GitObject {
  // These would end the line or the name early.
  const name = author.name.replace(/[<>\n\0]/g, '').trim()
  const stamp = `${name} <${author.email}> ${Math.floor(author.date.getTime() / MS_PER_SECOND)} +0000`
  const content = Buffer.from(`tree ${treeSha}\nauthor ${stamp}\ncommitter ${stamp}\n\n${message}\n`)
  return { sha: hashObject('commit', content), content }
}
