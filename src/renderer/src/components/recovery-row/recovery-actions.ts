import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { faArrowUpRightFromSquare, faDownload, faFolderOpen, faRightToBracket, faRotateRight } from '@fortawesome/free-solid-svg-icons'
import type { RecoveryAction } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'

export const RECOVERY_LABELS: Record<RecoveryAction, string> = {
  retry: 'Tentar de novo',
  'open-radmin': 'Abrir Radmin',
  'install-radmin': 'Instalar Radmin',
  login: 'Entrar de novo',
  'choose-minecraft-folder': 'Escolher pasta'
}

export const RECOVERY_ICONS: Record<RecoveryAction, IconDefinition> = {
  retry: faRotateRight,
  'open-radmin': faArrowUpRightFromSquare,
  'install-radmin': faDownload,
  login: faRightToBracket,
  'choose-minecraft-folder': faFolderOpen
}

export interface OfferedRecovery {
  action: RecoveryAction
  isBusy?: boolean
  onClick: () => void
}

export async function performRecovery(recovery: RecoveryAction, retry: () => Promise<void> | void): Promise<void> {
  switch (recovery) {
    case 'retry':
      return retry()
    case 'open-radmin':
      return hostApi.openRadmin()
    case 'install-radmin':
      return hostApi.installRadmin()
    case 'login':
      return hostApi.logout()
    case 'choose-minecraft-folder':
      return hostApi.pickMinecraftFolder()
  }
}
