import { faCircleXmark, faSpinner } from '@fortawesome/free-solid-svg-icons'
import type { JoinState, JoinWaitReason } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { Button } from '../../components/button/Button'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { Screen } from '../../components/screen/Screen'
import { StatePanel } from '../../components/state-panel/StatePanel'
import { useAsyncAction } from '../../hooks/use-async-action'

const waitReasonText = (reason: JoinWaitReason, owner: string): string => {
  switch (reason) {
    case 'github-unreachable':
      return 'Sem conexão com o GitHub. Tentando de novo.'
    case 'radmin-unavailable':
      return 'Radmin fora do ar: o pedido não chega.'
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
          <Button label="Cancelar" variant="secondary" isDisabled={isBusy} onClick={cancel} />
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
