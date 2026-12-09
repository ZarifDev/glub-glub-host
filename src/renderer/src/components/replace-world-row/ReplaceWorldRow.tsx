import { faFileImport } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import { hostApi } from '../../app/glub-glub-host'
import { useConfirmation } from '../../hooks/use-confirmation'
import { ListRow } from '../list-row/ListRow'

interface ReplaceWorldRowProps {
  isDisabled: boolean
  onReplace: (folder: string) => void
}

export function ReplaceWorldRow({ isDisabled, onReplace }: ReplaceWorldRowProps) {
  const { isArmed, arm, disarm } = useConfirmation()
  const [folder, setFolder] = useState<string>()

  const chooseFolder = async () => {
    const picked = await hostApi.pickWorldFolder()
    if (!picked) return
    setFolder(picked)
    arm()
  }
  const confirmReplace = () => {
    disarm()
    if (folder) onReplace(folder)
  }
  return (
    <ListRow
      label={isArmed ? 'Substituir o mundo? O atual fica num backup no GitHub.' : 'Trocar mundo'}
      icon={faFileImport}
      iconTone={isArmed ? 'danger' : undefined}
      labelTone={isArmed ? 'danger' : undefined}
      isDisabled={isDisabled}
      onClick={isArmed ? confirmReplace : () => void chooseFolder()}
    />
  )
}
