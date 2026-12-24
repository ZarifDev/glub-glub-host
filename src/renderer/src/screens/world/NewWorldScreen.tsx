import { faRotateRight } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import { DEFAULT_NEW_WORLD, type NewWorld } from '../../../../shared/new-world'
import { ConfirmAction } from '../../components/confirm-action/ConfirmAction'
import { NewWorldFields } from '../../components/new-world-fields/NewWorldFields'
import { Screen } from '../../components/screen/Screen'

interface NewWorldScreenProps {
  isDisabled: boolean
  onGenerate: (chosen: NewWorld) => void
  onBack: () => void
}

/** The choices come before the button that replaces the world. */
export function NewWorldScreen({ isDisabled, onGenerate, onBack }: NewWorldScreenProps) {
  const [chosen, setChosen] = useState(DEFAULT_NEW_WORLD)
  return (
    <Screen title="Gerar mundo novo" hasSections onBack={onBack}>
      <NewWorldFields chosen={chosen} isDisabled={isDisabled} onChange={(changed) => setChosen((current) => ({ ...current, ...changed }))} />
      <ConfirmAction
        label="Gerar mundo novo"
        hint="Começa um mundo do zero, para todos"
        icon={faRotateRight}
        warning="O mundo atual vai para os backups."
        confirmLabel="Gerar mundo novo"
        isDisabled={isDisabled}
        onConfirm={() => onGenerate(chosen)}
      />
    </Screen>
  )
}
