import { useState } from 'react'
import { hostApi } from '../../app/glub-glub-host'
import { Button } from '../../components/button/Button'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ListGroup } from '../../components/list-group/ListGroup'
import { Screen } from '../../components/screen/Screen'
import { TextFieldRow } from '../../components/text-field-row/TextFieldRow'
import { useAsyncAction } from '../../hooks/use-async-action'

interface NicknameScreenProps {
  suggestedNickname: string
  onSaved: () => void
}

export function NicknameScreen({ suggestedNickname, onSaved }: NicknameScreenProps) {
  const [nickname, setNickname] = useState(suggestedNickname)
  const { isBusy, errorMessage, run } = useAsyncAction()
  const save = () =>
    run(async () => {
      await hostApi.saveProfile({ playerName: nickname.trim(), hasAcceptedEula: true })
      onSaved()
    })

  return (
    <Screen
      title="Nick"
      onSubmit={save}
      footer={
        <>
          <ErrorMessage message={errorMessage} />
          <Button label="Continuar" isSubmit isBusy={isBusy} isDisabled={nickname.trim() === ''} />
        </>
      }
    >
      <ListGroup hasFields>
        <TextFieldRow label="Nick" value={nickname} onChange={setNickname} />
      </ListGroup>
    </Screen>
  )
}
