import { faRightFromBracket, faTrash } from '@fortawesome/free-solid-svg-icons'
import type { Group } from '../../../../shared/contract'
import type { ServerRemoval } from './use-server-removal'

/** The ways to get rid of a server, the same on its page and in its menu. Only the owner can take it from everyone. */
export function describeRemovals(server: Group, isOwner: boolean, { leaveServer, deleteServer }: ServerRemoval) {
  // In Google Drive only the code brings the server back.
  const codeReminder = server.driveFolderId ? ' Copie o código para poder voltar.' : ''
  const leaving = {
    label: isOwner ? 'Excluir da lista' : 'Sair da rede',
    hint: isOwner ? 'Tira só da sua lista' : 'Sai do servidor e da rede do Radmin',
    icon: faRightFromBracket,
    warning: isOwner ? `Tira ${server.name} só da sua lista. O mundo continua salvo.${codeReminder}` : `Você sai de ${server.name} e da rede.`,
    confirmLabel: isOwner ? 'Excluir da lista' : 'Sair',
    onConfirm: () => void leaveServer(server)
  }
  const deletion = {
    label: 'Excluir por completo',
    hint: 'Apaga o servidor para todos',
    icon: faTrash,
    warning: `Apaga ${server.name} para todos e deste PC: mundo, mods, backups e rede.`,
    confirmLabel: 'Excluir tudo',
    onConfirm: () => void deleteServer(server)
  }
  return isOwner ? [leaving, deletion] : [leaving]
}
