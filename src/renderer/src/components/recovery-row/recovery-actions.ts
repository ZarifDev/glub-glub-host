import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { faArrowUpRightFromSquare, faDownload, faFolderOpen, faRightToBracket, faRotateRight } from '@fortawesome/free-solid-svg-icons'
import type { RecoveryAction } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'

const RADMIN_DOWNLOAD_URL = 'https://www.radmin-vpn.com/br/'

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

export async function performRecovery(recovery: RecoveryAction, retry: () => Promise<void> | void): Promise<void> {
  switch (recovery) {
    case 'retry':
      return retry()
    case 'open-radmin':
      return hostApi.openRadmin()
    case 'install-radmin':
      return hostApi.openExternal(RADMIN_DOWNLOAD_URL)
    case 'login':
      return hostApi.logout()
    case 'choose-minecraft-folder':
      return hostApi.pickMinecraftFolder()
  }
}
