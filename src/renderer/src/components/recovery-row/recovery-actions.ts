import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { faFolderOpen, faRightToBracket, faRotateRight } from '@fortawesome/free-solid-svg-icons'
import type { RecoveryAction } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'

export const RECOVERY_LABELS: Record<RecoveryAction, string> = {
  retry: 'Tentar de novo',
  login: 'Entrar de novo',
  'choose-minecraft-folder': 'Escolher pasta'
}

export const RECOVERY_ICONS: Record<RecoveryAction, IconDefinition> = {
  retry: faRotateRight,
  login: faRightToBracket,
  'choose-minecraft-folder': faFolderOpen
}

export async function performRecovery(recovery: RecoveryAction, retry: () => Promise<void> | void): Promise<void> {
  switch (recovery) {
    case 'retry':
      return retry()
    case 'login':
      return hostApi.logout()
    case 'choose-minecraft-folder':
      return hostApi.pickMinecraftFolder()
  }
}
