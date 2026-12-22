import { useEffect, useState } from 'react'
import type { StorageKind } from '../../../../shared/contract'
import { isDriveInvite, isInviteCode } from '../../../../shared/storage-account'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useLoadedValue } from '../../hooks/use-loaded-value'

const readClipboard = () => hostApi.readClipboard()

/** Outlives the screen, so a code left on the clipboard does not join again each time it opens. */
let autoJoinedCode: string | undefined

/** The code being typed and the ways of asking to join with it: typed, pasted or just copied. */
export function useCodeJoin(hasAccountFor: (kind: StorageKind) => boolean) {
  const [inviteCode, setInviteCode] = useState('')
  const { isBusy, errorMessage, run } = useAsyncAction()
  const { value: copied = '' } = useLoadedValue(readClipboard, { refreshOnFocus: true })

  const requestJoin = async (code: string) => {
    if (!hasAccountFor(isDriveInvite(code) ? 'google-drive' : 'github')) return
    // Only marked past the sign-in, so coming back from it still joins by itself.
    if (code === copied.trim()) autoJoinedCode = code
    await hostApi.requestJoinWithCode(code)
  }
  const join = (code: string) => run(() => requestJoin(code))
  const pasteAndJoin = () =>
    run(async () => {
      const pasted = (await hostApi.readClipboard()).trim()
      if (pasted === '') throw new Error('Nada para colar')
      setInviteCode(pasted)
      await requestJoin(pasted)
    })

  // Copying the invite is enough, also while the app is behind: it joins by itself.
  useEffect(() => {
    const code = copied.trim()
    if (!isInviteCode(code) || code === autoJoinedCode) return
    setInviteCode(code)
    void join(code)
  }, [copied])

  const submit = () => (inviteCode.trim() === '' ? pasteAndJoin() : join(inviteCode.trim()))

  return { inviteCode, setInviteCode, isBusy, errorMessage, submit }
}
