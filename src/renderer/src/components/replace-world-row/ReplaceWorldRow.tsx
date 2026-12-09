import { faFileImport } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import { hostApi } from '../../app/glub-glub-host'
import { lastPathSegment } from '../../format/last-path-segment'
import { ActionRow } from '../action-row/ActionRow'
import { ConfirmPanel } from '../confirm-action/ConfirmPanel'

interface ReplaceWorldRowProps {
  isDisabled: boolean
  onReplace: (folder: string) => void
}

export function ReplaceWorldRow({ isDisabled, onReplace }: ReplaceWorldRowProps) {
  const [folder, setFolder] = useState<string>()

  const chooseFolder = async () => setFolder(await hostApi.pickWorldFolder())
  const confirm = () => {
    if (folder) onReplace(folder)
    setFolder(undefined)
  }
  if (folder) {
    return (
      <ConfirmPanel
        title={`Trocar pelo mundo ${lastPathSegment(folder)}?`}
        warning="O mundo atual é substituído para todo o grupo. Uma cópia fica nos backups."
        confirmLabel="Trocar mundo"
        onConfirm={confirm}
        onCancel={() => setFolder(undefined)}
      />
    )
  }
  return <ActionRow label="Trocar mundo" icon={faFileImport} isDisabled={isDisabled} onClick={() => void chooseFolder()} />
}
