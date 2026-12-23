import type { CommandAccess } from '../../../../shared/command-access'
import { SelectRow } from '../../components/select-row/SelectRow'

const ACCESS_OPTIONS: { value: CommandAccess; label: string }[] = [
  { value: 'always', label: 'Sempre' },
  { value: 'hosting', label: 'Só ao hospedar' },
  { value: 'never', label: 'Nunca' }
]

interface CommandAccessRowProps {
  access: CommandAccess
  isDisabled: boolean
  onChange: (access: CommandAccess) => void
}

export function CommandAccessRow({ access, isDisabled, onChange }: CommandAccessRowProps) {
  return (
    <SelectRow
      label="Comandos no jogo"
      hint="Quando a pessoa pode usar comandos como /gamemode"
      value={access}
      options={ACCESS_OPTIONS}
      isDisabled={isDisabled}
      onChange={(chosen) => onChange(chosen as CommandAccess)}
    />
  )
}
