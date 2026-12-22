import { HttpStatus } from '../github/http-status'
import { hasGoogleStatus, type GoogleClient } from './google-client'

const DOCS_ROOT = 'https://docs.googleapis.com/v1/documents'
const READ_FIELDS = 'revisionId,body(content(endIndex,paragraph(elements(textRun(content)))))'
// These documents are a few kilobytes.
const REGISTER_TIMEOUT_MS = 20_000
const BODY_START = 1
const CONFLICT_MESSAGE = 'Outra pessoa gravou antes'
const NO_REVISION_MESSAGE = 'Sem permissão para gravar no servidor'

interface DocumentResponse {
  revisionId?: string
  body?: { content?: { endIndex?: number; paragraph?: { elements?: { textRun?: { content?: string } }[] } }[] }
}

export interface RegisterState {
  text: string
  revisionId: string
  endIndex: number
}

export class DriveConflictError extends Error {
  constructor() {
    super(CONFLICT_MESSAGE)
  }
}

/** Plain characters only: the document drops some control and private ones. */
const toPlainText = (value: string): string => value.replace(/[^\x20-\x7e]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`)

/**
 * A small value in a Google Doc. Drive itself has no write that is refused when someone else wrote first;
 * the Docs API has (requiredRevisionId), and it is what keeps two hosts from both taking the lock.
 */
export class DocRegister {
  private readonly url: string

  constructor(
    private readonly client: GoogleClient,
    documentId: string
  ) {
    this.url = `${DOCS_ROOT}/${encodeURIComponent(documentId)}`
  }

  async read(signal?: AbortSignal): Promise<RegisterState> {
    const document = await this.client.requestJson<DocumentResponse>('GET', `${this.url}?fields=${encodeURIComponent(READ_FIELDS)}`, { signal, timeoutMs: REGISTER_TIMEOUT_MS })
    // Without it the write would not be conditional at all.
    if (!document.revisionId) throw new Error(NO_REVISION_MESSAGE)
    const content = document.body?.content ?? []
    const text = content.flatMap(({ paragraph }) => paragraph?.elements ?? []).map(({ textRun }) => textRun?.content ?? '').join('')
    return { text: text.trim(), revisionId: document.revisionId, endIndex: content.at(-1)?.endIndex ?? BODY_START + 1 }
  }

  /** Only over the state that was read; anything else written since makes this a DriveConflictError. */
  async replace(state: RegisterState, json: string, signal?: AbortSignal): Promise<void> {
    // The final line break of a document cannot be deleted.
    const lastIndex = state.endIndex - 1
    const requests = [
      ...(lastIndex > BODY_START ? [{ deleteContentRange: { range: { startIndex: BODY_START, endIndex: lastIndex } } }] : []),
      ...(json ? [{ insertText: { location: { index: BODY_START }, text: toPlainText(json) } }] : [])
    ]
    if (requests.length === 0) return
    try {
      await this.client.requestJson('POST', `${this.url}:batchUpdate`, {
        json: { requests, writeControl: { requiredRevisionId: state.revisionId } },
        signal,
        timeoutMs: REGISTER_TIMEOUT_MS
      })
    } catch (error) {
      // The API answers 400 for an old revision and nothing was applied.
      if (hasGoogleStatus(error, HttpStatus.badRequest)) {
        console.warn('Gravação recusada pelo Google Docs', error)
        throw new DriveConflictError()
      }
      throw error
    }
  }
}
