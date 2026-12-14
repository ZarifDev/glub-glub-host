import { readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { BackupEntry } from '../../shared/contract'
import type { GitHubClient } from '../github/client'
import { listBranches, readBranchHead, readCommitTree } from '../github/git-data'
import { isMissingFileError, PARTIAL_FILE_SUFFIX } from '../storage/stored-file'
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
    return (await readdir(backupsDir, { withFileTypes: true })).filter((entry) => entry.isDirectory() && !entry.name.endsWith(PARTIAL_FILE_SUFFIX)).map((entry) => entry.name)
  } catch (error) {
    if (isMissingFileError(error)) return []
    throw error
  }
}

async function listFolderBackups(dir: string): Promise<BackupEntry[]> {
  const names = await listBackupFolders(dir)
  return Promise.all(names.map(async (name) => ({ name, location: 'local' as const, createdAt: backupDate(name)?.toISOString(), bytes: await folderBytes(join(dir, name)) })))
}

/** Several folders, since the ones made before the player chose another stay where they were. */
export async function listLocalBackups(backupsDirs: string[]): Promise<BackupEntry[]> {
  // A chosen folder that cannot be read must not hide the backups in the others.
  const perFolder = await Promise.all(
    backupsDirs.map((dir) =>
      listFolderBackups(dir).catch((error: unknown) => {
        console.warn('Pasta de backups não lida', dir, error)
        return []
      })
    )
  )
  return perFolder.flat()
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
export async function deleteLocalBackup(backupsDirs: string[], name: string): Promise<void> {
  for (const dir of backupsDirs) {
    if ((await listBackupFolders(dir)).includes(name)) return rm(join(dir, name), { recursive: true, force: true })
  }
  throw new Error(UNKNOWN_BACKUP_MESSAGE)
}
