import type { Group } from '../../../../shared/contract'
import { ListGroup } from '../../components/list-group/ListGroup'
import { Screen } from '../../components/screen/Screen'
import { ServerHero } from '../../components/server-status/ServerHero'
import { useGlowProfiles } from '../main/use-glow-profiles'
import { AutoSwitchRow } from '../server/AutoSwitchRow'
import { ServerOptionsFields } from '../server/ServerOptionsFields'
import { DRAFT_HERO } from './describe-draft-hero'
import './new-server.css'
import { NewServerActions } from './NewServerActions'
import type { ServerDraft } from './use-server-draft'

interface NewServerHomeProps {
  draft: ServerDraft
  activeGroup?: Group
  serverMemoryMb?: number
  onCancel: () => void
  onChooseWorld?: () => void
}

/** The card starts as the field of the name and, once saved, opens into the one of the server. */
export function NewServerHome({ draft, activeGroup, serverMemoryMb, onCancel, onChooseWorld }: NewServerHomeProps) {
  const { profiles, stateProfiles, enabledStates } = useGlowProfiles()
  const { stage } = draft
  const isEditing = stage === 'editing'
  const isCreated = stage === 'created' || stage === 'settled'
  return (
    <Screen onSubmit={onChooseWorld ?? draft.create}>
      <ServerHero
        view={DRAFT_HERO[stage]}
        feedbackKey={stage}
        isField={isEditing}
        glowProfiles={profiles}
        glowStateProfiles={stateProfiles}
        glowSelection={enabledStates}
        title={
          isEditing ? (
            <input
              className="new-server-name"
              aria-label="Nome do servidor"
              title="Nome que todos veem na lista"
              value={draft.name}
              data-suggested={!draft.isNamed || undefined}
              autoFocus
              spellCheck={false}
              autoComplete="off"
              onFocus={(event) => !draft.isNamed && event.target.select()}
              onChange={(event) => draft.rename(event.target.value)}
            />
          ) : (
            (isCreated && activeGroup?.name) || draft.name
          )
        }
      />
      <NewServerActions draft={draft} onCancel={onCancel} onChooseWorld={onChooseWorld} />
      <fieldset className="server-settings" inert={!isEditing}>
        <ServerOptionsFields groupInfo={draft.groupInfo} chosenMemoryMb={serverMemoryMb} canEdit isSessionActive={false} versions={draft.versions} isVersionEditable={!draft.isVersionOfPack}>
          <ListGroup title="Rede">
            <AutoSwitchRow groupInfo={draft.groupInfo} canEdit isSessionActive={false} />
          </ListGroup>
        </ServerOptionsFields>
      </fieldset>
    </Screen>
  )
}
