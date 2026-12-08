import type { GroupInvite, GroupSettings, RuntimePaths, SessionStatus, TransferProgress } from '../../shared/contract'

export interface PlaySessionDeps {
  invite: GroupInvite
  playerName: string
  serverDir: string
  findRadminIp(): Promise<string | undefined>
  ensureRuntime(settings: GroupSettings, onProgress: (progress: TransferProgress, message: string) => void): Promise<RuntimePaths>
  publishStatus(status: SessionStatus): void
}

export class PlaySession {
  constructor(private readonly deps: PlaySessionDeps) {}

  async play(): Promise<void> {
    throw new Error('PlaySession.play pendente')
  }

  async stop(): Promise<void> {
    throw new Error('PlaySession.stop pendente')
  }
}
