type ShaByPath = ReadonlyMap<string, { sha: string }>

/** Paths `target` must write to match `source`. */
export const findChanged = (source: ShaByPath, target: ShaByPath): string[] =>
  [...source].filter(([path, file]) => target.get(path)?.sha !== file.sha).map(([path]) => path)

/** Paths `target` must remove to match `source`. */
export const findRemoved = (source: ReadonlyMap<string, unknown>, target: ReadonlyMap<string, unknown>): string[] =>
  [...target.keys()].filter((path) => !source.has(path))
