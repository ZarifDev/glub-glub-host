const compareVersions = (left: string, right: string): number => left.localeCompare(right, undefined, { numeric: true })

/** A Maven version range as mods.toml writes it, such as "[1.20,1.21)", "[1.20.1]" or "[1.19,1.20),[1.20.1,)". */
export function isInVersionRange(version: string, range: string): boolean {
  const intervals = [...range.matchAll(/([[(])([^[\]()]*)([\])])/g)]
  // A bare version is only a recommendation in Maven, so it excludes nothing.
  if (intervals.length === 0) return true
  return intervals.some(([, open, body, close]) => {
    const [from, to = from] = body.split(',').map((part) => part.trim())
    const isAbove = !from || compareVersions(version, from) > 0 || (open === '[' && compareVersions(version, from) === 0)
    const isBelow = !to || compareVersions(version, to) < 0 || (close === ']' && compareVersions(version, to) === 0)
    return isAbove && isBelow
  })
}
