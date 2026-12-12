import { faCircleXmark, faSpinner } from '@fortawesome/free-solid-svg-icons'
import type { ReactNode } from 'react'
import type { JoinState, JoinWaitReason } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { Button } from '../../components/button/Button'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { RadminLink } from '../../components/radmin-link/RadminLink'
import { Screen } from '../../components/screen/Screen'
import { StatePanel } from '../../components/state-panel/StatePanel'
import { useAsyncAction } from '../../hooks/use-async-action'

const waitReasonText = (reason: JoinWaitReason, owner: string): ReactNode => {
  switch (reason) {
    case 'github-unreachable':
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

export function JoinPendingScreen({ state }: { state: JoinState }) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const { repo } = state
  const isDeclined = state.phase === 'declined'
  const owner = repo?.owner ?? 'o dono'

  const askAgain = () => run(() => hostApi.requestJoin(repo!))
  const cancel = () => run(() => hostApi.cancelJoin())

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
          detail={state.waitReason && waitReasonText(state.waitReason, owner)}
        />
      )}
    </Screen>
  )
}
