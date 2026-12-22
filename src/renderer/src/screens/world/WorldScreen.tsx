import { faGithub, faGoogleDrive } from '@fortawesome/free-brands-svg-icons'
import { faClockRotateLeft, faFolderOpen, faSeedling, faUpRightFromSquare } from '@fortawesome/free-solid-svg-icons'
import type { ReactNode } from 'react'
import type { Group } from '../../../../shared/contract'
import { repoUrl } from '../../../../shared/world-repo'
import { hostApi } from '../../app/glub-glub-host'
import { ActionRow } from '../../components/action-row/ActionRow'
import { ConfirmAction } from '../../components/confirm-action/ConfirmAction'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ListGroup } from '../../components/list-group/ListGroup'
import { ReplaceWorldRow } from '../../components/replace-world-row/ReplaceWorldRow'
import { Screen } from '../../components/screen/Screen'
import { useAsyncAction } from '../../hooks/use-async-action'

interface WorldScreenProps {
  group: Group
  canEdit: boolean
  isSessionActive: boolean
  onOpenBackups: () => void
  onBack: () => void
  /** Where the group is kept, and the way to change it. */
  storageSection?: ReactNode
}

export function WorldScreen({ group, canEdit, isSessionActive, onOpenBackups, onBack, storageSection }: WorldScreenProps) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const isDisabled = isSessionActive || isBusy
  return (
    <Screen title="Mundo" onBack={onBack}>
      <ListGroup title="Arquivos">
        <ActionRow label="Abrir pasta do mundo" icon={faFolderOpen} trailingIcon={faUpRightFromSquare} onClick={() => void run(() => hostApi.openGroupFolder('world'))} />
        <ActionRow label="Backups" icon={faClockRotateLeft} onClick={onOpenBackups} />
        <ActionRow label={group.driveFolderId ? 'Ver no Google Drive' : 'Ver no GitHub'} icon={group.driveFolderId ? faGoogleDrive : faGithub} trailingIcon={faUpRightFromSquare} onClick={() => void run(() => hostApi.openExternal(repoUrl(group)))} />
      </ListGroup>
      {storageSection}
      {canEdit && (
        <ListGroup title="Alterar mundo">
          <ReplaceWorldRow isDisabled={isDisabled} onReplace={(folder) => void run(() => hostApi.replaceWorld(group, folder))} />
          <ConfirmAction
            label="Gerar mundo novo"
            icon={faSeedling}
            warning="O mundo atual vai para os backups."
            confirmLabel="Gerar mundo novo"
            isDisabled={isDisabled}
            onConfirm={() => void run(() => hostApi.deleteWorld(group))}
          />
        </ListGroup>
      )}
      <ErrorMessage message={errorMessage} />
    </Screen>
  )
}
