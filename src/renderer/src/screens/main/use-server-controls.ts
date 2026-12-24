import { useEffect, useState } from 'react'
import type { Group, HostingMode, HostLock, SessionStatus } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'

interface ServerControlsOptions {
  group: Group
  status: SessionStatus
  /** Something besides these actions is using the group. */
  isGroupBusy: boolean
  onProfileChanged: () => void
}

/** What can be asked of the server and of its place on this PC, with the confirmations still open. */
export function useServerControls({ group, status, isGroupBusy, onProfileChanged }: ServerControlsOptions) {
  const { isBusy, errorMessage, run, clearError } = useAsyncAction()
  const isRemovalBlocked = isBusy || isGroupBusy
  const stopAction = useAsyncAction()
  const cancelAction = useAsyncAction()
  const renaming = useAsyncAction()
  const joining = useAsyncAction()
  // Each of these shows in the same place, so an old failure must not outlive the next try.
  const clearActionErrors = () => [clearError, stopAction.clearError, cancelAction.clearError, renaming.clearError, joining.clearError].forEach((clear) => clear())
  const play = (mode?: HostingMode) => {
    clearActionErrors()
    return run(() => hostApi.play(group, mode))
  }
  const stop = () => {
    clearActionErrors()
    return stopAction.run(() => hostApi.stop(group))
  }
  const cancelTransfer = () => {
    clearActionErrors()
    return cancelAction.run(() => hostApi.cancelTransfer())
  }
  // Hosting joins the network by itself; someone joining a friend's server needs it too.
  const joinNetwork = () => group.radminNetwork && joining.run(() => hostApi.joinRadmin())
  const [closingHost, setClosingHost] = useState<HostLock>()
  useEffect(() => {
    if (closingHost && (status.host?.login !== closingHost.login || status.host.startedAt !== closingHost.startedAt)) setClosingHost(undefined)
  }, [closingHost, status.host])
  const closeRemoteServer = () => {
    if (!closingHost) return
    setClosingHost(undefined)
    void run(() => hostApi.closeRemoteServer(group, closingHost))
  }
  const rename = (name: string) =>
    renaming.run(async () => {
      await hostApi.renameGroup(group, name)
      onProfileChanged()
    })
  const actionError = cancelAction.errorMessage ?? stopAction.errorMessage ?? errorMessage ?? renaming.errorMessage ?? joining.errorMessage

  return {
    isBusy, isRemovalBlocked, actionError, play, stop, cancelTransfer, isStopBusy: stopAction.isBusy, isCancelBusy: cancelAction.isBusy, isRenaming: renaming.isBusy,
    joinNetwork, rename, closingHost, setClosingHost, closeRemoteServer
  }
}
