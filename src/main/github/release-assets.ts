import { setTimeout as delay } from 'node:timers/promises'
import type { WorldRepo } from '../../shared/contract'
import type { AssetStore } from '../group-storage/group-storage'
import { SerialQueue } from '../storage/serial-queue'
import { GitHubClient, hasStatus, type GitHubCredentials } from './client'
import { HttpStatus } from './http-status'

const UPLOADS_ROOT = 'https://uploads.github.com'
const BINARY_MEDIA_TYPE = 'application/octet-stream'
// Same secondary limit as blob uploads: 80 content writes per minute.
const UPLOAD_INTERVAL_MS = 800

interface Release {
  id: number
  assets: { id: number; name: string; url: string; state: string }[]
}

async function findOrCreateRelease(client: GitHubClient, tag: string, signal?: AbortSignal): Promise<Release> {
  try {
    return await client.requestJson<Release>('GET', `/releases/tags/${tag}`, { signal })
  } catch (error) {
    if (!hasStatus(error, HttpStatus.notFound)) throw error
    return client.requestJson<Release>('POST', '/releases', { signal, body: { tag_name: tag, name: tag } })
  }
}

/** With everything it holds, and the tag it was made for. */
export async function deleteRelease(client: GitHubClient, tag: string, signal: AbortSignal): Promise<void> {
  try {
    const { id } = await client.requestJson<Release>('GET', `/releases/tags/${tag}`, { signal })
    await client.requestJson('DELETE', `/releases/${id}`, { signal })
    await client.requestJson('DELETE', `/git/refs/tags/${tag}`, { signal })
  } catch (error) {
    if (!hasStatus(error, HttpStatus.notFound)) throw error
  }
}

/** Release assets hold files too big or too many for the repository itself. */
export async function openReleaseStore(repo: WorldRepo, credentials: GitHubCredentials, tag: string, signal?: AbortSignal): Promise<AssetStore> {
  const client = GitHubClient.forRepo(repo, credentials)
  const release = await findOrCreateRelease(client, tag, signal)
  // A cut upload leaves an unusable asset that still takes its name.
  for (const broken of release.assets.filter((asset) => asset.state !== 'uploaded')) {
    await client.requestJson('DELETE', `/releases/assets/${broken.id}`, { signal })
  }
  const uploaded = new Map(release.assets.filter((asset) => asset.state === 'uploaded').map((asset) => [asset.name, asset.url]))
  const uploadUrl = `${UPLOADS_ROOT}/repos/${repo.owner}/${repo.name}/releases/${release.id}/assets`
  // Between starts, whoever is sending: several may be on their way at once.
  const pace = new SerialQueue()
  return {
    async put(name, content) {
      signal?.throwIfAborted()
      const existing = uploaded.get(name)
      if (existing) return existing
      await pace.run(() => delay(UPLOAD_INTERVAL_MS, undefined, { signal }))
      const response = await fetch(`${uploadUrl}?name=${encodeURIComponent(name)}`, {
        signal,
        method: 'POST',
        headers: { Authorization: `Bearer ${credentials.token}`, 'Content-Type': BINARY_MEDIA_TYPE },
        body: new Uint8Array(await content())
      })
      if (!response.ok) throw new Error(`Falha no envio (${response.status})`)
      const { url } = (await response.json()) as { url: string }
      uploaded.set(name, url)
      return url
    }
  }
}
