export interface TreeDiff {
  changed: string[]
  removed: string[]
}

/** Paths `target` must write or remove to become equal to `source`. */
export function diffTrees(
  source: ReadonlyMap<string, { sha: string }>,
  target: ReadonlyMap<string, { sha: string }>
): TreeDiff {
  const changed = [...source].filter(([path, file]) => target.get(path)?.sha !== file.sha).map(([path]) => path)
  const removed = [...target.keys()].filter((path) => !source.has(path))
  return { changed, removed }
}
