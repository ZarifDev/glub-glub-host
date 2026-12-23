import { faRotateRight } from '@fortawesome/free-solid-svg-icons'
import type { ReactNode } from 'react'
import type { JoinState, JoinWaitReason } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { Button } from '../../components/button/Button'
import { CopyRow } from '../../components/copy-row/CopyRow'
import { ListGroup } from '../../components/list-group/ListGroup'
import { RadminLink } from '../../components/radmin-link/RadminLink'
import { StepScreen } from '../../components/step-screen/StepScreen'
import { useAsyncAction } from '../../hooks/use-async-action'

const waitReasonText = (reason: JoinWaitReason, owner: string): ReactNode => {
  switch (reason) {
    case 'storage-unreachable':
      return 'Sem internet. Tentando de novo.'
    case 'radmin-unavailable':
      return (
        <>
          <RadminLink /> desligado. O pedido não chega.
        </>
      )
    case 'radmin-not-joined':
      return (
        <>
          O <RadminLink /> não entrou na rede do convite.
        </>
      )
    case 'owner-offline':
      return `${owner} está offline. O pedido continua aberto.`
  }
}

export function JoinPendingScreen({ state, login }: { state: JoinState; login: string }) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const { repo, network, waitReason } = state
  const isDeclined = state.phase === 'declined'
  const owner = repo?.owner ?? 'o dono'

  const askAgain = () => run(() => hostApi.requestJoin(repo!))
  const cancel = () => run(() => hostApi.cancelJoin())
  const isUnheard = waitReason === 'radmin-not-joined' || waitReason === 'owner-offline'

  return (
    <StepScreen
      title={repo?.name ?? 'Pedido'}
      description={isDeclined ? 'Pedido recusado' : `Aguardando ${owner}`}
      errorMessage={errorMessage}
      actions={
        <>
          {isDeclined && repo && <Button label="Pedir de novo" icon={faRotateRight} isBusy={isBusy} onClick={askAgain} />}
          <Button label="Cancelar" variant="danger-secondary" isDisabled={isBusy} onClick={cancel} />
        </>
      }
      bottom={
        !isDeclined && isUnheard && (
          <ListGroup title="Sem resposta?">
            {network && <CopyRow label="Rede do Radmin" value={network.name} />}
            {network?.password && <CopyRow label="Senha da rede" value={network.password} shownValue="••••••" />}
            {/* Added by login, the player gets in without the request ever arriving. */}
            <CopyRow label="Peça para adicionar" value={login} />
          </ListGroup>
        )
      }
    >
      {!isDeclined && waitReason && <p className="step-screen-description">{waitReasonText(waitReason, owner)}</p>}
    </StepScreen>
  )
}
