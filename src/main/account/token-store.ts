import { safeStorage } from 'electron'
import { rm } from 'node:fs/promises'
import { readFileIfExists, writeFileAtomic } from '../storage/stored-file'

const ENCRYPTION_UNAVAILABLE_MESSAGE = 'Criptografia do Windows indisponível'

export function encryptSecret(text: string): Buffer {
  if (!safeStorage.isEncryptionAvailable()) throw new Error(ENCRYPTION_UNAVAILABLE_MESSAGE)
  return safeStorage.encryptString(text)
}

export const decryptSecret = (encrypted: Buffer): string => safeStorage.decryptString(encrypted)

export class TokenStore {
  constructor(private readonly path: string) {}

  async load(): Promise<string | undefined> {
    const encrypted = await readFileIfExists(this.path)
    return encrypted === undefined ? undefined : decryptSecret(encrypted)
  }

  save(token: string): Promise<void> {
    return writeFileAtomic(this.path, encryptSecret(token))
  }

  clear(): Promise<void> {
    return rm(this.path, { force: true })
  }
}
