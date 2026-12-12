import { faGithub } from '@fortawesome/free-brands-svg-icons'
import { faClockRotateLeft, faFolderOpen, faSeedling, faUpRightFromSquare } from '@fortawesome/free-solid-svg-icons'
import type { Group } from '../../../../shared/contract'
import { repoUrl } from '../../../../shared/world-repo'
import { hostApi } from '../../app/glub-glub-host'
import { ActionRow } from '../../components/action-row/ActionRow'
import { ConfirmAction } from '../../components/confirm-action/ConfirmAction'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ListGroup } from '../../components/list-group/ListGroup'
import { ReplaceWorldRow } from '../../components/replace-world-row/ReplaceWorldRow'
import { Screen } from '../../components/screen/Screen'
import { OnlineModeRow } from '../../components/online-mode-row/OnlineModeRow'
import { useAsyncAction } from '../../hooks/use-async-action'
import type { GroupInfoState } from '../../hooks/use-group-info'

interface WorldScreenProps {
  group: Group
  groupInfo: GroupInfoState
  canEdit: boolean
  isSessionActive: boolean
  onOpenBackups: () => void
  onBack: () => void
}

export function WorldScreen({ group, groupInfo, canEdit, isSessionActive, onOpenBackups, onBack }: WorldScreenProps) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const isDisabled = isSessionActive || isBusy
  return (
    <Screen title="Mundo" onBack={onBack}>
      <ListGroup title="Arquivos">
        <ActionRow label="Abrir pasta do mundo" icon={faFolderOpen} trailingIcon={faUpRightFromSquare} onClick={() => void run(() => hostApi.openGroupFolder('world'))} />
        <ActionRow label="Backups" icon={faClockRotateLeft} onClick={onOpenBackups} />
        <ActionRow label="Ver no GitHub" icon={faGithub} trailingIcon={faUpRightFromSquare} onClick={() => void run(() => hostApi.openExternal(repoUrl(group)))} />
      </ListGroup>
      <OnlineModeRow groupInfo={groupInfo} isEditable={canEdit && !isSessionActive} />
      {canEdit && (
        <ListGroup title="Alterar mundo">
          <ReplaceWorldRow isDisabled={isDisabled} onReplace={(folder) => void run(() => hostApi.replaceWorld(folder))} />
          <ConfirmAction
            label="Gerar mundo novo"
            icon={faSeedling}
            warning="O atual some para o grupo e fica nos backups. O novo nasce ao abrir o servidor."
            confirmLabel="Gerar mundo novo"
            isDisabled={isDisabled}
            onConfirm={() => void run(() => hostApi.deleteWorld())}
          />
        </ListGroup>
      )}
      <ErrorMessage message={errorMessage} />
    </Screen>
  )
}
