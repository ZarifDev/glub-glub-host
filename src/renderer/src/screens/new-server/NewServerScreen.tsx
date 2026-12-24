import { startTransition, useState } from 'react'
import type { Group, StorageKind } from '../../../../shared/contract'
import type { Invitee } from '../../hooks/use-known-players'
import { GroupTabs, type MainView } from '../main/GroupTabs'
import { NewServerHome } from './NewServerHome'
import { NewServerMembers } from './NewServerMembers'
import { NewServerMods } from './NewServerMods'
import { NewServerWorld } from './NewServerWorld'
import type { ServerDraft } from './use-server-draft'

interface NewServerScreenProps {
  draft: ServerDraft
  /** The group in use, which is the new one once it is created. */
  activeGroup?: Group
  servers: Group[]
  self: Invitee[]
  serverMemoryMb?: number
  hasAccountFor: (kind: StorageKind) => boolean
  onCancel: () => void
}

/** The page of a server before it exists: the same tabs and options, kept here until it is saved. */
export function NewServerScreen({ draft, activeGroup, servers, self, serverMemoryMb, hasAccountFor, onCancel }: NewServerScreenProps) {
  const [openView, setOpenView] = useState<MainView>('home')
  // What is being created shows on the first tab.
  const view = draft.stage === 'editing' ? openView : 'home'
  const [isWorldSeen, setIsWorldSeen] = useState(false)
  const show = (next: MainView) => {
    if (next === 'world') setIsWorldSeen(true)
    startTransition(() => setOpenView(next))
  }
  return (
    <GroupTabs view={view} onViewChange={show}>
      {view === 'world' ? (
        <NewServerWorld draft={draft} hasAccountFor={hasAccountFor} onCancel={onCancel} />
      ) : view === 'mods' ? (
        <NewServerMods draft={draft} />
      ) : view === 'members' ? (
        <NewServerMembers draft={draft} servers={servers} self={self} />
      ) : (
        <NewServerHome draft={draft} activeGroup={activeGroup} serverMemoryMb={serverMemoryMb} onCancel={onCancel} onChooseWorld={isWorldSeen ? undefined : () => show('world')} />
      )}
    </GroupTabs>
  )
}
