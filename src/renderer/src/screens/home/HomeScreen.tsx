import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { faPlus, faRightToBracket } from '@fortawesome/free-solid-svg-icons'
import type { ReactNode } from 'react'
import type { StorageKind } from '../../../../shared/contract'
import { skipMouseFocus } from '../../components/button/skip-mouse-focus'
import { LoadedContent } from '../../components/loaded-content/LoadedContent'
import { MorphIcon } from '../../components/morph-icon/MorphIcon'
import { NearbyGroupList } from '../../components/nearby-group-list/NearbyGroupList'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ScreenFrame } from '../../components/screen-frame/ScreenFrame'
import { ReceivedInvites } from '../../components/received-invites/ReceivedInvites'
import { useNearbyGroups } from '../../hooks/use-nearby-groups'
import './home-screen.css'

interface HomeScreenProps {
  /** The way to the profile and the app settings, which need no group. */
  header: ReactNode
  hasAccountFor: (kind: StorageKind) => boolean
  /** What went wrong on the way here. */
  errorMessage?: string
  onChooseCode: () => void
  onChooseCreate: () => void
}

/** The home of whoever is in no group yet. */
export function HomeScreen({ header, hasAccountFor, errorMessage: arrivalError, onChooseCode, onChooseCreate }: HomeScreenProps) {
  const { nearbyGroups, isBusy, errorMessage, join } = useNearbyGroups(hasAccountFor)
  const choice = (label: string, icon: IconDefinition, onClick: () => void) => (
    <button className="choice-tile" type="button" disabled={isBusy} onMouseDown={skipMouseFocus} onClick={onClick}>
      <MorphIcon icon={icon} />
      <span>{label}</span>
    </button>
  )

  return (
    <ScreenFrame>
      <div className="home-screen">
        <header className="home-header">{header}</header>
        <h1 className="screen-title">Começar</h1>
        <div className="home-screen-rest">
          <ErrorMessage message={errorMessage ?? arrivalError} />
          <ReceivedInvites />
          <LoadedContent value={nearbyGroups.length > 0 ? nearbyGroups : undefined}>
            {(groups) => <NearbyGroupList groups={groups} isBusy={isBusy} onJoin={join} />}
          </LoadedContent>
        </div>
        <div className="choice-tiles">
          {choice('Criar servidor', faPlus, onChooseCreate)}
          {choice('Entrar em um servidor', faRightToBracket, onChooseCode)}
        </div>
      </div>
    </ScreenFrame>
  )
}
