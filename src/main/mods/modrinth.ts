const MODRINTH_API = 'https://api.modrinth.com/v2'
// Modrinth asks every client to name itself.
const CLIENT_NAME = 'glub-glub-host'
const SERVER_UNSUPPORTED = 'unsupported'

interface ModrinthVersion {
  project_id: string
  date_published: string
  game_versions?: string[]
  files: { url: string; filename: string; size: number; primary: boolean; hashes: { sha1: string } }[]
  dependencies?: { project_id?: string; dependency_type: string }[]
}

interface ModrinthProject {
  id: string
  server_side: string
}

export interface ModSource {
  url: string
  isClientOnly: boolean
}

async function requestModrinth<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(MODRINTH_API + path, {
    signal,
    method: body ? 'POST' : 'GET',
    headers: { 'User-Agent': CLIENT_NAME, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  })
  if (!response.ok) throw new Error(`Modrinth respondeu ${response.status}`)
  return (await response.json()) as T
}

export interface ModrinthFile {
  name: string
  url: string
  sha1: string
  size: number
}

/** The newest file, for this loader and game version, of every project the given files declare as required. */
export async function findRequiredFiles(hashes: string[], loader: string, minecraftVersion: string, signal?: AbortSignal): Promise<ModrinthFile[]> {
  if (hashes.length === 0) return []
  const known = await requestModrinth<Record<string, ModrinthVersion>>('/version_files', { hashes, algorithm: 'sha1' }, signal)
  const projects = new Set(
    Object.values(known).flatMap((version) =>
      (version.dependencies ?? []).flatMap((needed) => (needed.dependency_type === 'required' && needed.project_id ? [needed.project_id] : []))
    )
  )
  const query = `loaders=${encodeURIComponent(JSON.stringify([loader]))}&game_versions=${encodeURIComponent(JSON.stringify([minecraftVersion]))}`
  const found: ModrinthFile[] = []
  for (const project of projects) {
    const [newest] = await requestModrinth<ModrinthVersion[]>(`/project/${encodeURIComponent(project)}/version?${query}`, undefined, signal)
    const file = newest?.files.find((candidate) => candidate.primary) ?? newest?.files[0]
    if (file) found.push({ name: file.filename, url: file.url, sha1: file.hashes.sha1, size: file.size })
  }
  return found
}

/** By the sha1 of each given file, the release published after it for this loader and game version. */
export async function findNewerFiles(hashes: string[], loader: string, minecraftVersion: string): Promise<Map<string, ModrinthFile>> {
  if (hashes.length === 0) return new Map()
  const query = { hashes, algorithm: 'sha1' }
  const current = await requestModrinth<Record<string, ModrinthVersion>>('/version_files', query)
  const latest = await requestModrinth<Record<string, ModrinthVersion>>('/version_files/update', {
    ...query,
    loaders: [loader],
    game_versions: [minecraftVersion],
    version_types: ['release']
  })
  const newer = new Map<string, ModrinthFile>()
  for (const [sha1, version] of Object.entries(latest)) {
    // Someone on a beta newer than the last release is not sent back.
    if (!current[sha1] || version.date_published <= current[sha1].date_published) continue
    const file = version.files.find((candidate) => candidate.primary) ?? version.files[0]
    newer.set(sha1, { name: file.filename, url: file.url, sha1: file.hashes.sha1, size: file.size })
  }
  return newer
}

/** The Minecraft version most of the files were made for. Undefined when Modrinth knows none of them. */
export async function findGameVersion(hashes: string[]): Promise<string | undefined> {
  if (hashes.length === 0) return undefined
  const known = await requestModrinth<Record<string, ModrinthVersion>>('/version_files', { hashes, algorithm: 'sha1' })
  const votes = new Map<string, number>()
  for (const { game_versions = [] } of Object.values(known)) for (const version of game_versions) votes.set(version, (votes.get(version) ?? 0) + 1)
  // Many mods work on several versions; the one shared by the most is the pack's, and in a tie the newest.
  return [...votes].sort(([one, oneVotes], [other, otherVotes]) => otherVotes - oneVotes || other.localeCompare(one, 'en', { numeric: true }))[0]?.[0]
}

/** Where each file can be downloaded from, by its sha1. Files Modrinth does not know are left out. */
export async function findModSources(hashes: string[], signal?: AbortSignal): Promise<Map<string, ModSource>> {
  const versions = await requestModrinth<Record<string, ModrinthVersion>>('/version_files', { hashes, algorithm: 'sha1' }, signal)
  const found = Object.entries(versions)
  if (found.length === 0) return new Map()
  const projectIds = [...new Set(found.map(([, version]) => version.project_id))]
  const projects = await requestModrinth<ModrinthProject[]>(`/projects?ids=${encodeURIComponent(JSON.stringify(projectIds))}`, undefined, signal)
  const clientOnly = new Set(projects.filter((project) => project.server_side === SERVER_UNSUPPORTED).map((project) => project.id))
  return new Map(
    found.flatMap(([sha1, version]) => {
      const file = version.files.find((candidate) => candidate.hashes.sha1 === sha1)
      return file ? [[sha1, { url: file.url, isClientOnly: clientOnly.has(version.project_id) }] as const] : []
    })
  )
}
