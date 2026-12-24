import { MAX_SEED_LENGTH, resolveNewWorld, type NewWorld } from '../../../../shared/new-world'
import { ListGroup } from '../list-group/ListGroup'
import { SelectRow } from '../select-row/SelectRow'
import { TextField } from '../text-field/TextField'
import { ToggleRow } from '../toggle-row/ToggleRow'

type Choices<Value extends string> = { value: Value; label: string }[]

const GAME_MODE_OPTIONS: Choices<NewWorld['gameMode']> = [
  { value: 'survival', label: 'Sobrevivência' },
  { value: 'creative', label: 'Criativo' },
  { value: 'adventure', label: 'Aventura' }
]
const DIFFICULTY_OPTIONS: Choices<NewWorld['difficulty']> = [
  { value: 'peaceful', label: 'Pacífico' },
  { value: 'easy', label: 'Fácil' },
  { value: 'normal', label: 'Normal' },
  { value: 'hard', label: 'Difícil' }
]
const TYPE_OPTIONS: Choices<NewWorld['type']> = [
  { value: 'normal', label: 'Normal' },
  { value: 'flat', label: 'Superplano' },
  { value: 'large-biomes', label: 'Biomas grandes' },
  { value: 'amplified', label: 'Amplificado' }
]

interface NewWorldFieldsProps {
  chosen: NewWorld
  isDisabled?: boolean
  onChange: (changed: Partial<NewWorld>) => void
}

/** What can only be chosen before a world exists. */
export function NewWorldFields({ chosen, isDisabled, onChange }: NewWorldFieldsProps) {
  // Hardcore settles the difficulty, and the one picked comes back when it is turned off.
  const { difficulty } = resolveNewWorld(chosen)
  return (
    <>
      <TextField
        label="Semente (vazio sorteia uma)"
        hint="A mesma semente cria sempre o mesmo mapa"
        value={chosen.seed}
        maxLength={MAX_SEED_LENGTH}
        isDisabled={isDisabled}
        isFocusedAtOnce={false}
        onChange={(seed) => onChange({ seed })}
      />
      <ListGroup title="Mundo novo">
        <SelectRow label="Modo de jogo" hint="Como todos começam no mundo" value={chosen.gameMode} options={GAME_MODE_OPTIONS} isDisabled={isDisabled} onChange={(value) => onChange({ gameMode: value as NewWorld['gameMode'] })} />
        <SelectRow label="Dificuldade" hint="Força dos monstros e da fome" value={difficulty} options={DIFFICULTY_OPTIONS} isDisabled={isDisabled || chosen.isHardcore} onChange={(value) => onChange({ difficulty: value as NewWorld['difficulty'] })} />
        <SelectRow label="Tipo de mapa" hint="Formato do terreno" value={chosen.type} options={TYPE_OPTIONS} isDisabled={isDisabled} onChange={(value) => onChange({ type: value as NewWorld['type'] })} />
        <ToggleRow label="Estruturas" hint="Vilas, templos e masmorras aparecem no mapa" isOn={chosen.hasStructures} isDisabled={isDisabled} onChange={(hasStructures) => onChange({ hasStructures })} />
        <ToggleRow label="Hardcore" hint="Quem morre não volta a jogar. Não dá para desligar depois" isOn={chosen.isHardcore} isDisabled={isDisabled} onChange={(isHardcore) => onChange({ isHardcore })} />
      </ListGroup>
    </>
  )
}
