import { faCopy } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import type { Group } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useCopy } from '../../hooks/use-copy'
import { ConfirmDialog } from '../confirm-action/ConfirmDialog'
import { ContextMenu, type MenuPosition } from '../context-menu/ContextMenu'
import { CopyFeedback } from '../copy-feedback/CopyFeedback'
import { describeRemovals } from './describe-removals'
import './server-menu.css'
import type { ServerRemoval } from './use-server-removal'

export interface ServerMenuTarget {
  server: Group
  position: MenuPosition
}

interface ServerMenuProps {
  target: ServerMenuTarget
  isOwner: boolean
  isLocked: boolean
  removal: ServerRemoval
}

/** The menu of a server in the list; it stays mounted for the question and the answer that may follow. */
export function ServerMenu({ target: { server, position }, isOwner, isLocked, removal }: ServerMenuProps) {
  const [isOpen, setIsOpen] = useState(true)
  const [askedLabel, setAskedLabel] = useState<string>()
  const { isCopied, errorMessage: copyError, copy } = useCopy()
  const { errorMessage: codeError, run } = useAsyncAction()
  const removals = describeRemovals(server, isOwner, removal)
  const asked = removals.find(({ label }) => label === askedLabel)
  const items = [
    { label: 'Copiar código', icon: faCopy, onSelect: () => void run(async () => copy(await hostApi.readInviteCode({ owner: server.owner, name: server.name }))) },
    ...removals.map(({ label, icon }) => ({ label, icon, isDestructive: true, isDisabled: isLocked, onSelect: () => setAskedLabel(label) }))
  ]
  return (
    <>
      {isOpen && <ContextMenu position={position} items={items} onClose={() => setIsOpen(false)} />}
      <span className="server-menu-origin copy-anchor" style={{ left: position.x, top: position.y }}>
        <CopyFeedback isCopied={isCopied} hasFailed={Boolean(codeError ?? copyError)} />
      </span>
      {asked && (
        <ConfirmDialog
          title={asked.label}
          warning={asked.warning}
          confirmLabel={asked.confirmLabel}
          readingIcon={asked.icon}
          onConfirm={() => {
            setAskedLabel(undefined)
            asked.onConfirm()
          }}
          onCancel={() => setAskedLabel(undefined)}
        />
      )}
    </>
  )
}
