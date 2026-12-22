import { faCircleXmark, faSpinner } from '@fortawesome/free-solid-svg-icons'
import type { ReactNode } from 'react'
import type { JoinState, JoinWaitReason } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { Button } from '../../components/button/Button'
import { CopyRow } from '../../components/copy-row/CopyRow'
import { ListGroup } from '../../components/list-group/ListGroup'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { RadminLink } from '../../components/radmin-link/RadminLink'
import { Screen } from '../../components/screen/Screen'
import { StatePanel } from '../../components/state-panel/StatePanel'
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
      return `${owner} está offline. O pedido segue de pé.`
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
    <Screen
      title={repo?.name ?? 'Pedido'}
      footer={
        <>
          <ErrorMessage message={errorMessage} />
          {isDeclined && repo && <Button label="Pedir de novo" isBusy={isBusy} onClick={askAgain} />}
          <Button label="Cancelar" variant="danger-secondary" isDisabled={isBusy} onClick={cancel} />
        </>
      }
    >
      {isDeclined ? (
        <StatePanel icon={faCircleXmark} tone="danger" title="Pedido recusado" />
      ) : (
        <StatePanel
          icon={faSpinner}
          isSpinning
          tone="accent"
          title={`Aguardando ${owner}`}
          detail={waitReason && waitReasonText(waitReason, owner)}
        />
      )}
      {!isDeclined && isUnheard && (
        <ListGroup title="Sem resposta?">
          {network && <CopyRow label="Rede do Radmin" value={network.name} />}
          {network?.password && <CopyRow label="Senha da rede" value={network.password} shownValue="••••••" />}
          {/* Added by login, the player gets in without the request ever arriving. */}
          <CopyRow label="Peça para adicionar" value={login} />
        </ListGroup>
      )}
    </Screen>
  )
}
