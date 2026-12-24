import { useState } from 'react'
import type { Group } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'

const REFUSED_MESSAGE = 'O GitHub não deixou excluir'

interface ServerRemovalOptions {
  onRemoved: () => Promise<string | undefined>
  /** The person confirms with GitHub, and then the deletion goes on. */
  onPermissionNeeded: (server: Group) => void
}

/** Lives above the screens, since the server going away takes its own screen with it. */
export function useServerRemoval({ onRemoved, onPermissionNeeded }: ServerRemovalOptions) {
  const [server, setServer] = useState<Group>()
  const { errorMessage, run } = useAsyncAction()
  const remove = async (target: Group, action: () => Promise<void>) => {
    setServer(target)
    await run(action)
    setServer(undefined)
  }
  return {
    /** The one on its way out. */
    server,
    errorMessage,
    leaveServer: (target: Group) =>
      remove(target, async () => {
        await hostApi.leaveGroup(target)
        await onRemoved()
      }),
    deleteServer: (target: Group, hasJustAllowed = false) =>
      remove(target, async () => {
        const { isAllowed, leftover } = await hostApi.deleteGroup(target)
        if (!isAllowed) {
          if (hasJustAllowed) throw new Error(REFUSED_MESSAGE)
          return onPermissionNeeded(target)
        }
        await onRemoved()
        if (leftover) throw new Error(leftover)
      })
  }
}

export type ServerRemoval = ReturnType<typeof useServerRemoval>
