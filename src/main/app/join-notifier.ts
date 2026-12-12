import { Notification } from 'electron'
import type { JoinRequest } from '../../shared/contract'

const TITLE = 'Pedido de entrada'

/** Tells the owner even with the window closed or behind the game; each person only once per run. */
export function createJoinNotifier(open: () => void): (requests: JoinRequest[]) => void {
  const notified = new Set<string>()
  return (requests) => {
    for (const { login, playerName } of requests.filter((request) => !notified.has(request.login))) {
      notified.add(login)
      const notification = new Notification({ title: TITLE, body: `${playerName || login} quer entrar. Abra o app para aceitar.` })
      notification.on('click', open)
      notification.show()
    }
  }
}
