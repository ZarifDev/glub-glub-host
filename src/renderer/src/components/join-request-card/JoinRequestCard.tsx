import type { JoinRequest } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import { Avatar } from '../avatar/Avatar'
import { Button } from '../button/Button'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { ListGroup } from '../list-group/ListGroup'
import { ListRow } from '../list-row/ListRow'
import './join-request-card.css'

export function JoinRequestCard({ request }: { request: JoinRequest }) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const answer = (isAccepted: boolean) => run(() => hostApi.answerJoinRequest(request.login, isAccepted))
  return (
    <>
      <ListGroup>
        <ListRow leading={<Avatar login={request.login} />} label={request.playerName} value={request.login} />
        <div className="join-request-answers">
          <Button label="Recusar" variant="secondary" isDisabled={isBusy} onClick={() => void answer(false)} />
          <Button label="Aceitar" isDisabled={isBusy} onClick={() => void answer(true)} />
        </div>
      </ListGroup>
      <ErrorMessage message={errorMessage} />
    </>
  )
}
