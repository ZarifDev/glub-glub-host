const MODRINTH_API = 'https://api.modrinth.com/v2'
// Modrinth asks every client to name itself.
const CLIENT_NAME = 'glub-glub-host'
const SERVER_UNSUPPORTED = 'unsupported'

interface ModrinthVersion {
  project_id: string
  files: { url: string; hashes: { sha1: string } }[]
}

interface ModrinthProject {
  id: string
  server_side: string
}

export interface ModSource {
  url: string
  isClientOnly: boolean
}

async function requestModrinth<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(MODRINTH_API + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'User-Agent': CLIENT_NAME, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  })
  if (!response.ok) throw new Error(`Modrinth respondeu ${response.status}`)
  return (await response.json()) as T
}

/** Where each file can be downloaded from, by its sha1. Files Modrinth does not know are left out. */
export async function findModSources(hashes: string[]): Promise<Map<string, ModSource>> {
  const versions = await requestModrinth<Record<string, ModrinthVersion>>('/version_files', { hashes, algorithm: 'sha1' })
  const found = Object.entries(versions)
  if (found.length === 0) return new Map()
  const projectIds = [...new Set(found.map(([, version]) => version.project_id))]
  const projects = await requestModrinth<ModrinthProject[]>(`/projects?ids=${encodeURIComponent(JSON.stringify(projectIds))}`)
  const clientOnly = new Set(projects.filter((project) => project.server_side === SERVER_UNSUPPORTED).map((project) => project.id))
  return new Map(
    found.flatMap(([sha1, version]) => {
      const file = version.files.find((candidate) => candidate.hashes.sha1 === sha1)
      return file ? [[sha1, { url: file.url, isClientOnly: clientOnly.has(version.project_id) }] as const] : []
    })
  )
}
