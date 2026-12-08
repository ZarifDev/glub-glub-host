import { faUser } from '@fortawesome/free-solid-svg-icons'
import type { JoinRequest } from '../../../shared/contract'
import { useAsyncAction } from '../hooks/use-async-action'
import { mineServer } from '../mine-server'
import { ActionRow } from './ActionRow'
import { ErrorText } from './ErrorText'
import { Group } from './Group'

export function JoinRequests({ requests }: { requests: JoinRequest[] }) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  if (requests.length === 0) return null

  const answer = (login: string, isAccepted: boolean) => run(() => mineServer.answerJoinRequest(login, isAccepted))
  return (
    <>
      <Group title="Pedidos de entrada">
        {requests.map((request) => (
          <div key={request.login} className="request">
            <ActionRow label={request.playerName} value={request.login} icon={faUser} />
            <div className="row-split">
              <button className="row row-choice row-danger" disabled={isBusy} onClick={() => answer(request.login, false)}>
                Recusar
              </button>
              <button className="row row-choice" disabled={isBusy} onClick={() => answer(request.login, true)}>
                Aceitar
              </button>
            </div>
          </div>
        ))}
      </Group>
      <ErrorText message={errorMessage} />
    </>
  )
}
