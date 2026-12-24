import { createHash, randomUUID } from 'node:crypto'
import { isAmbiguousGoogleFailure, type GoogleClient, type GoogleRequest } from './google-client'

const FILES_URL = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files'
const UPLOAD_FIELDS = 'fields=id,md5Checksum'
const RESUMABLE_ATTEMPTS = 3
const PAGE_SIZE = 1000
// Above this Google asks for a resumable upload.
const MAX_MULTIPART_BYTES = 5 * 1024 * 1024
const BINARY_MEDIA_TYPE = 'application/octet-stream'
const FILE_ID = /^[\w-]+$/
const INVALID_ID_MESSAGE = 'Arquivo do Drive inválido'
const STORED_DIFFERENTLY_MESSAGE = 'O Drive guardou um arquivo diferente do enviado'

export const FOLDER_MEDIA_TYPE = 'application/vnd.google-apps.folder'
export const DOCUMENT_MEDIA_TYPE = 'application/vnd.google-apps.document'

export interface DriveFile {
  id: string
  name: string
  createdTime?: string
  properties?: Record<string, string>
  owners?: { emailAddress: string }[]
  capabilities?: { canEdit?: boolean }
}

export interface NewDriveFile {
  name: string
  parents?: string[]
  mimeType?: string
  properties?: Record<string, string>
}

export const driveFileUrl = (id: string, query = ''): string => {
  if (!FILE_ID.test(id)) throw new Error(INVALID_ID_MESSAGE)
  return `${FILES_URL}/${id}${query}`
}

export const driveDownloadUrl = (id: string): string => driveFileUrl(id, '?alt=media')

const quoted = (value: string): string => `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`

export const inFolder = (folderId: string): string => `${quoted(folderId)} in parents and trashed = false`
export const named = (name: string): string => `name = ${quoted(name)}`
/** An e-mail, or `me`. */
export const ownedBy = (login: string): string => `${quoted(login)} in owners`
export const nameContains = (text: string): string => `name contains ${quoted(text)}`

export async function listDriveFiles(client: GoogleClient, query: string, fields: string, signal?: AbortSignal): Promise<DriveFile[]> {
  const files: DriveFile[] = []
  let pageToken: string | undefined
  do {
    const params = new URLSearchParams({ q: query, pageSize: String(PAGE_SIZE), fields: `nextPageToken,files(${fields})`, ...(pageToken && { pageToken }) })
    const page = await client.requestJson<{ files?: DriveFile[]; nextPageToken?: string }>('GET', `${FILES_URL}?${params}`, { signal })
    files.push(...(page.files ?? []))
    pageToken = page.nextPageToken
  } while (pageToken)
  return files
}

/** A folder or an empty document. */
export async function createDriveItem(client: GoogleClient, file: NewDriveFile, signal?: AbortSignal): Promise<string> {
  return (await client.requestJson<DriveFile>('POST', `${FILES_URL}?fields=id`, { json: file, signal })).id
}

export async function copyDriveFile(client: GoogleClient, id: string, copy: NewDriveFile, signal?: AbortSignal): Promise<string> {
  return (await client.requestJson<DriveFile>('POST', driveFileUrl(id, '/copy?fields=id'), { json: copy, signal, isRetryable: true })).id
}

export async function updateDriveItem(client: GoogleClient, id: string, change: object, signal?: AbortSignal): Promise<void> {
  await client.requestJson('PATCH', driveFileUrl(id, '?fields=id'), { json: change, signal, isRetryable: true })
}

function multipartBody(file: NewDriveFile, content: Buffer): { content: Buffer; mediaType: string } {
  const boundary = `glub-${randomUUID()}`
  const head = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(file)}\r\n--${boundary}\r\nContent-Type: ${BINARY_MEDIA_TYPE}\r\n\r\n`
  return { content: Buffer.concat([Buffer.from(head), content, Buffer.from(`\r\n--${boundary}--`)]), mediaType: `multipart/related; boundary=${boundary}` }
}

interface StoredUpload {
  id: string
  md5Checksum?: string
}

/** A cut one starts over in a new session, instead of asking how far the old one got. */
async function uploadResumable(client: GoogleClient, file: NewDriveFile, content: Buffer, request: GoogleRequest): Promise<StoredUpload> {
  for (let attempt = 1; ; attempt++) {
    const session = await client.read('POST', `${UPLOAD_URL}?uploadType=resumable&${UPLOAD_FIELDS}`, { ...request, json: file, isRetryable: true }, async (response) => response.headers.get('location'))
    // The login goes with the bytes, so the address must be Google's.
    if (!session || new URL(session).origin !== new URL(UPLOAD_URL).origin) throw new Error(STORED_DIFFERENTLY_MESSAGE)
    try {
      return await client.requestJson<StoredUpload>('PUT', session, { ...request, bytes: { content, mediaType: BINARY_MEDIA_TYPE } })
    } catch (error) {
      if (!isAmbiguousGoogleFailure(error) || attempt === RESUMABLE_ATTEMPTS) throw error
    }
  }
}

/**
 * Safe to repeat: a copy left by a lost answer is named by nothing and is cleaned up later. The checksum is Drive's
 * own, so a file cut on the way never counts as stored.
 */
export async function uploadDriveFile(client: GoogleClient, file: NewDriveFile, content: Buffer, request: Pick<GoogleRequest, 'signal' | 'onRateLimitWait'> = {}): Promise<string> {
  const stored =
    content.length <= MAX_MULTIPART_BYTES
      ? await client.requestJson<StoredUpload>('POST', `${UPLOAD_URL}?uploadType=multipart&${UPLOAD_FIELDS}`, { ...request, isRetryable: true, bytes: multipartBody(file, content) })
      : await uploadResumable(client, file, content, request)
  if (stored.md5Checksum !== createHash('md5').update(content).digest('hex')) {
    // A mod is looked up by name, so a broken one left there would pass for the good one.
    await updateDriveItem(client, stored.id, { trashed: true })
    throw new Error(STORED_DIFFERENTLY_MESSAGE)
  }
  return stored.id
}
