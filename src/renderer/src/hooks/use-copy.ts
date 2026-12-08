import { useState } from 'react'
import { mineServer } from '../mine-server'

const COPIED_FEEDBACK_MS = 1500

export function useCopy() {
  const [isCopied, setIsCopied] = useState(false)

  async function copy(text: string): Promise<void> {
    await mineServer.copyText(text)
    setIsCopied(true)
    setTimeout(() => setIsCopied(false), COPIED_FEEDBACK_MS)
  }

  return { isCopied, copy }
}
