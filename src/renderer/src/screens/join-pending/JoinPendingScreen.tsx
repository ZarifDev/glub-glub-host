import { faCheck, faCircleXmark, faCopy, faSpinner } from '@fortawesome/free-solid-svg-icons'
import type { GitHubAccount, JoinState } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { Button } from '../../components/button/Button'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { Screen } from '../../components/screen/Screen'
import { StatePanel } from '../../components/state-panel/StatePanel'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useCopy } from '../../hooks/use-copy'

const ASK_OWNER_HINT = 'Peça ao dono para adicionar seu login do GitHub'
const GITHUB_UNREACHABLE_HINT = 'Sem internet. Tentando de novo.'

export function JoinPendingScreen({ state, account }: { state: JoinState; account: GitHubAccount }) {
  const { isCopied, errorMessage: copyErrorMessage, copy } = useCopy()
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
          <ErrorMessage message={errorMessage ?? copyErrorMessage} />
          {isDeclined && repo && <Button label="Pedir de novo" isBusy={isBusy} onClick={askAgain} />}
          {!isDeclined && (
            <Button
              label={isCopied ? 'Copiado' : `Copiar ${account.login}`}
              icon={isCopied ? faCheck : faCopy}
              onClick={() => void copy(account.login)}
            />
          )}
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
          detail={state.waitReason === 'github-unreachable' ? GITHUB_UNREACHABLE_HINT : ASK_OWNER_HINT}
        />
      )}
    </Screen>
  )
}
