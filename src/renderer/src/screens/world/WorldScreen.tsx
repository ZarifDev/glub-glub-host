import { faGithub, faGoogleDrive } from '@fortawesome/free-brands-svg-icons'
import { faEarthAmericas, faFolderOpen, faSeedling, faUpRightFromSquare } from '@fortawesome/free-solid-svg-icons'
import type { ReactNode } from 'react'
import type { Group, LocalSettings } from '../../../../shared/contract'
import { repoUrl } from '../../../../shared/world-repo'
import { hostApi } from '../../app/glub-glub-host'
import { ActionRow } from '../../components/action-row/ActionRow'
import { BackupsSection } from '../../components/backups-section/BackupsSection'
import { ConfirmAction } from '../../components/confirm-action/ConfirmAction'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ListGroup } from '../../components/list-group/ListGroup'
import { ReplaceWorldRow } from '../../components/replace-world-row/ReplaceWorldRow'
import { Screen } from '../../components/screen/Screen'
import { SyncSelect } from '../../components/sync-select/SyncSelect'
import { useAsyncAction } from '../../hooks/use-async-action'

interface WorldScreenProps {
  group: Group
  settings: LocalSettings
  canEdit: boolean
  isSessionActive: boolean
  /** Where the group is kept, and the way to change it. */
  storageSection?: ReactNode
}

export function WorldScreen({ group, settings, canEdit, isSessionActive, storageSection }: WorldScreenProps) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const isDisabled = isSessionActive || isBusy
  return (
    <Screen page={{ title: 'Mundo', icon: faEarthAmericas, summary: group.driveFolderId ? 'No Google Drive' : 'No GitHub' }}>
      <ListGroup title="Arquivos">
        <ActionRow label="Abrir pasta do mundo" icon={faFolderOpen} trailingIcon={faUpRightFromSquare} onClick={() => void run(() => hostApi.openGroupFolder('world'))} />
        <ActionRow label={group.driveFolderId ? 'Ver no Google Drive' : 'Ver no GitHub'} icon={group.driveFolderId ? faGoogleDrive : faGithub} trailingIcon={faUpRightFromSquare} onClick={() => void run(() => hostApi.openExternal(repoUrl(group)))} />
      </ListGroup>
      <ListGroup title="Nuvem" hasFields>
        {storageSection}
        <SyncSelect settings={settings} />
      </ListGroup>
      <BackupsSection group={group} limit={settings.backupLimit} />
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
