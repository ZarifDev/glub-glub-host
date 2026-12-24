import { faArrowUpRightFromSquare, faEarthAmericas, faFolderOpen, faRotateRight } from '@fortawesome/free-solid-svg-icons'
import { useState, type ReactNode } from 'react'
import type { Group, LocalSettings } from '../../../../shared/contract'
import type { NewWorld } from '../../../../shared/new-world'
import { repoUrl } from '../../../../shared/world-repo'
import { hostApi } from '../../app/glub-glub-host'
import { ActionRow } from '../../components/action-row/ActionRow'
import { BackupsSection } from '../../components/backups-section/BackupsSection'
import { Button } from '../../components/button/Button'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ListGroup } from '../../components/list-group/ListGroup'
import { ReplaceWorldButton } from '../../components/replace-world-button/ReplaceWorldButton'
import { Screen } from '../../components/screen/Screen'
import { SectionToggle } from '../../components/section-toggle/SectionToggle'
import { SyncSelect } from '../../components/sync-select/SyncSelect'
import { useAsyncAction } from '../../hooks/use-async-action'
import type { GroupInfoState } from '../../hooks/use-group-info'
import { RulesGroup } from '../server/RulesGroup'
import { useServerOptions } from '../server/use-server-options'
import { NewWorldScreen } from './NewWorldScreen'
import './world-screen.css'

interface WorldScreenProps {
  group: Group
  groupInfo: GroupInfoState
  settings: LocalSettings
  canEdit: boolean
  isSessionActive: boolean
  /** Where the group is kept, and the way to change it. */
  storageSection?: ReactNode
}

export function WorldScreen({ group, groupInfo, settings, canEdit, isSessionActive, storageSection }: WorldScreenProps) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const opening = useAsyncAction()
  const [areRulesOpen, setAreRulesOpen] = useState(false)
  const [isMakingWorld, setIsMakingWorld] = useState(false)
  const rules = useServerOptions(groupInfo, canEdit, isSessionActive)
  const isDisabled = isSessionActive || isBusy
  if (isMakingWorld) {
    const generate = (chosen: NewWorld) => {
      setIsMakingWorld(false)
      void run(async () => {
        await hostApi.deleteWorld(group, chosen)
        // A later change of the options is saved on top of these.
        groupInfo.refresh()
      })
    }
    return <NewWorldScreen isDisabled={isDisabled} onGenerate={generate} onBack={() => setIsMakingWorld(false)} />
  }
  return (
    <Screen
      page={{ title: 'Mundo', icon: faEarthAmericas, summary: group.driveFolderId ? 'No Google Drive' : 'No GitHub' }}
      heroActions={canEdit && (
        <div className="world-actions">
          <ReplaceWorldButton isDisabled={isDisabled} onReplace={(folder) => void run(() => hostApi.replaceWorld(group, folder))} />
          <Button size="prominent" variant="danger-secondary" label="Recriar mundo" hint="Começa um mundo do zero, para todos" icon={faRotateRight} isDisabled={isDisabled} onClick={() => setIsMakingWorld(true)} />
        </div>
      )}
    >
      <ListGroup title="Arquivos">
        <ActionRow label="Abrir pasta do mundo" hint="Abre os arquivos do mundo neste PC" trailingIcon={faFolderOpen} onClick={() => void opening.run(() => hostApi.openGroupFolder('world'))} />
        {storageSection}
        <SyncSelect settings={settings} />
        <ActionRow label={group.driveFolderId ? 'Ver no Google Drive' : 'Ver no GitHub'} hint="Abre o servidor no navegador" trailingIcon={faArrowUpRightFromSquare} onClick={() => void opening.run(() => hostApi.openExternal(repoUrl(group)))} />
      </ListGroup>
      <SectionToggle title="Regras" isOpen={areRulesOpen} onToggle={() => setAreRulesOpen(!areRulesOpen)} />
      {areRulesOpen && <RulesGroup info={groupInfo.info} isDisabled={rules.isDisabled} change={rules.change} />}
      <ErrorMessage message={rules.errorMessage} />
      <BackupsSection group={group} settings={settings} />
      <ErrorMessage message={errorMessage ?? opening.errorMessage} />
    </Screen>
  )
}
