import { readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { BackupEntry } from '../../shared/contract'
import type { GitHubClient } from '../github/client'
import { listBranches, readBranchHead, readCommitTree } from '../github/git-data'
import { isMissingFileError } from '../storage/stored-file'
import { backupDate } from '../sync/backup-retention'
import { BACKUP_BRANCH_PREFIX } from './backup-branches'

const UNKNOWN_BACKUP_MESSAGE = 'Backup não encontrado'

async function folderBytes(dir: string): Promise<number> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true })
  const sizes = await Promise.all(entries.filter((entry) => entry.isFile()).map(async (entry) => (await stat(join(entry.parentPath, entry.name))).size))
  return sizes.reduce((sum, size) => sum + size, 0)
}

async function listBackupFolders(backupsDir: string): Promise<string[]> {
  try {
    return (await readdir(backupsDir, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name)
  } catch (error) {
    if (isMissingFileError(error)) return []
    throw error
  }
}

export async function listLocalBackups(backupsDir: string): Promise<BackupEntry[]> {
  const names = await listBackupFolders(backupsDir)
  return Promise.all(
    names.map(async (name) => ({ name, location: 'local' as const, createdAt: backupDate(name)?.toISOString(), bytes: await folderBytes(join(backupsDir, name)) }))
  )
}

export async function listGitHubBackups(client: GitHubClient, signal: AbortSignal): Promise<BackupEntry[]> {
  const branches = await listBranches(client, BACKUP_BRANCH_PREFIX, signal)
  return Promise.all(
    branches.map(async (branch) => {
      const head = await readBranchHead(client, branch, signal)
      const blobs = head ? (await readCommitTree(client, head, signal)).blobs : new Map()
      const bytes = [...blobs.values()].reduce((sum, blob) => sum + blob.size, 0)
      const createdAt = backupDate(branch.slice(BACKUP_BRANCH_PREFIX.length))?.toISOString()
      return { name: branch, location: 'github' as const, createdAt, bytes }
    })
  )
}

/** Only a name read back from the folder is deleted, so a crafted name cannot reach outside it. */
export async function deleteLocalBackup(backupsDir: string, name: string): Promise<void> {
  if (!(await listBackupFolders(backupsDir)).includes(name)) throw new Error(UNKNOWN_BACKUP_MESSAGE)
  await rm(join(backupsDir, name), { recursive: true, force: true })
}
