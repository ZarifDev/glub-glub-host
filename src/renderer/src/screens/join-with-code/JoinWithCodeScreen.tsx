import { faPaste } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import type { StorageKind } from '../../../../shared/contract'
import { isDriveInvite } from '../../../../shared/storage-account'
import { hostApi } from '../../app/glub-glub-host'
import { Button } from '../../components/button/Button'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ListGroup } from '../../components/list-group/ListGroup'
import { Screen } from '../../components/screen/Screen'
import { TextFieldRow } from '../../components/text-field-row/TextFieldRow'
import { useAsyncAction } from '../../hooks/use-async-action'

interface JoinWithCodeScreenProps {
  hasAccountFor: (kind: StorageKind) => boolean
  onBack: () => void
}

export function JoinWithCodeScreen({ hasAccountFor, onBack }: JoinWithCodeScreenProps) {
  const [inviteCode, setInviteCode] = useState('')
  const { isBusy, errorMessage, run } = useAsyncAction()
  const hasCode = inviteCode.trim() !== ''

  const requestJoin = async (code: string) => {
    if (hasAccountFor(isDriveInvite(code) ? 'google-drive' : 'github')) await hostApi.requestJoinWithCode(code)
  }
  const join = (code: string) => run(() => requestJoin(code))
  const pasteAndJoin = () =>
    run(async () => {
      const pasted = (await hostApi.readClipboard()).trim()
      if (pasted === '') throw new Error('Nada para colar')
      setInviteCode(pasted)
      await requestJoin(pasted)
    })

  return (
    <Screen
      title="Entrar com código"
      onBack={onBack}
      onSubmit={() => hasCode && join(inviteCode.trim())}
      footer={
        <>
          <ErrorMessage message={errorMessage} />
          {hasCode ? (
            <Button label="Entrar" isSubmit isBusy={isBusy} />
          ) : (
            <Button label="Colar e entrar" icon={faPaste} isBusy={isBusy} onClick={pasteAndJoin} />
          )}
        </>
      }
    >
      <ListGroup hasFields>
        <TextFieldRow label="Código ou dono/grupo" value={inviteCode} onChange={setInviteCode} />
      </ListGroup>
    </Screen>
  )
}
