import type { ServerOptions } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import type { GroupInfoState } from '../../hooks/use-group-info'

/** Saved in the group, so it holds for whoever hosts and takes effect when the server opens. */
export function useServerOptions(groupInfo: GroupInfoState, canEdit: boolean, isSessionActive: boolean) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const options = groupInfo.info?.serverOptions
  const isDisabled = !canEdit || isSessionActive || !options || isBusy
  const change = (changed: Partial<ServerOptions>) =>
    run(async () => {
      if (!options) return
      const serverOptions = { ...options, ...changed }
      await hostApi.setServerOptions(serverOptions)
      groupInfo.update({ serverOptions })
    })
  return { options, isDisabled, change, errorMessage }
}
