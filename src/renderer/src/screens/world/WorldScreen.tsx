import { faClockRotateLeft, faFolderOpen, faTrash, faUpRightFromSquare } from '@fortawesome/free-solid-svg-icons'
import type { Group } from '../../../../shared/contract'
import { repoUrl } from '../../../../shared/world-repo'
import { hostApi } from '../../app/glub-glub-host'
import { ActionRow } from '../../components/action-row/ActionRow'
import { ConfirmAction } from '../../components/confirm-action/ConfirmAction'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ListGroup } from '../../components/list-group/ListGroup'
import { ModsRows } from '../../components/mods-rows/ModsRows'
import { ReplaceWorldRow } from '../../components/replace-world-row/ReplaceWorldRow'
import { Screen } from '../../components/screen/Screen'
import { VersionRow } from '../../components/version-row/VersionRow'
import { useAsyncAction } from '../../hooks/use-async-action'

interface WorldScreenProps {
  group: Group
  isOwner: boolean
  isSessionActive: boolean
  onOpenBackups: () => void
  onBack: () => void
}

export function WorldScreen({ group, isOwner, isSessionActive, onOpenBackups, onBack }: WorldScreenProps) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const isDisabled = isSessionActive || isBusy
  return (
    <Screen title="Mundo" onBack={onBack}>
      <VersionRow isOwner={isOwner} isEditBlocked={isSessionActive} />
      <ModsRows isOwner={isOwner} isDisabled={isDisabled} />
      <ListGroup title="Arquivos">
        <ActionRow label="Abrir pasta do mundo" icon={faFolderOpen} trailingIcon={faUpRightFromSquare} onClick={() => void run(() => hostApi.openGroupFolder('world'))} />
        <ActionRow label="Backups" icon={faClockRotateLeft} onClick={onOpenBackups} />
        <ActionRow label="Ver no GitHub" icon={faUpRightFromSquare} trailingIcon={faUpRightFromSquare} onClick={() => void run(() => hostApi.openExternal(repoUrl(group)))} />
      </ListGroup>
      {isOwner && (
        <ListGroup title="Alterar mundo">
          <ReplaceWorldRow isDisabled={isDisabled} onReplace={(folder) => void run(() => hostApi.replaceWorld(folder))} />
          <ConfirmAction
            label="Apagar mundo"
            icon={faTrash}
            warning="O mundo some para todo o grupo. Uma cópia fica nos backups."
            confirmLabel="Apagar mundo"
            isDisabled={isDisabled}
            onConfirm={() => void run(() => hostApi.deleteWorld())}
          />
        </ListGroup>
      )}
      <ErrorMessage message={errorMessage} />
    </Screen>
  )
}
