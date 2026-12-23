import { faFileImport } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import { hostApi } from '../../app/glub-glub-host'
import { lastPathSegment } from '../../format/last-path-segment'
import { Button } from '../button/Button'
import { ConfirmDialog } from '../confirm-action/ConfirmDialog'

interface ReplaceWorldButtonProps {
  isDisabled: boolean
  onReplace: (folder: string) => void
}

export function ReplaceWorldButton({ isDisabled, onReplace }: ReplaceWorldButtonProps) {
  const [folder, setFolder] = useState<string>()

  const chooseFolder = async () => setFolder(await hostApi.pickWorldFolder())
  const confirm = () => {
    if (folder) onReplace(folder)
    setFolder(undefined)
  }
  return (
    <>
      <Button label="Trocar mundo" hint="Põe um mundo deste PC no lugar do atual, para todos" size="prominent" icon={faFileImport} isDisabled={isDisabled} onClick={() => void chooseFolder()} />
      {folder && (
        <ConfirmDialog
          title={`Trocar pelo mundo ${lastPathSegment(folder)}?`}
          warning="Troca para todo o servidor. O atual vai para os backups."
          confirmLabel="Trocar mundo"
          onConfirm={confirm}
          onCancel={() => setFolder(undefined)}
        />
      )}
    </>
  )
}
