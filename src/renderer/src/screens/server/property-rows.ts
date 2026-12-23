import { MS_PER_MINUTE } from '../../../../shared/initial-states'
import { DISABLED_PROPERTY, type DedicatedProperty } from '../../../../shared/server-properties'
import type { SelectOption } from '../../components/select-row/SelectRow'

const numbers = (values: number[], labelOf: (value: number) => string): SelectOption[] => values.map((value) => ({ value: String(value), label: labelOf(value) }))
const OFF: SelectOption = { value: '0', label: 'Desligada' }
const NEVER: SelectOption = { value: '0', label: 'Nunca' }

/** Without options, a row is on or off. */
export interface PropertyRow {
  name: DedicatedProperty
  label: string
  hint: string
  /** LAN does not have it, and the row says so. */
  isDedicatedOnly?: boolean
  options?: SelectOption[]
}

export const PLAYER_ROWS: PropertyRow[] = [
  { name: 'max-players', label: 'Vagas', hint: 'Máximo de pessoas ao mesmo tempo', options: numbers([2, 4, 6, 8, 10, 15, 20, 30, 50, 100], String) },
  { name: 'player-idle-timeout', label: 'Tirar quem está parado', hint: 'Desconecta quem fica esse tempo sem jogar', options: [NEVER, ...numbers([5, 10, 15, 30, 60], (minutes) => `${minutes} min`)] }
]

export const RULE_ROWS: PropertyRow[] = [
  { name: 'allow-flight', label: 'Permitir voar', hint: 'Desligado, o jogo expulsa quem fica muito tempo no ar' },
  { name: 'spawn-monsters', label: 'Monstros', hint: 'Monstros nascem sozinhos no mundo' },
  { name: 'spawn-animals', label: 'Animais', hint: 'Animais nascem sozinhos. No dedicado, desligar apaga os que já existem' },
  { name: 'spawn-protection', label: 'Proteção do spawn', isDedicatedOnly: true, hint: 'Perto do spawn, só quem tem comandos mexe nos blocos', options: [OFF, ...numbers([4, 8, 16, 32, 64], (blocks) => `${blocks} blocos`)] },
  { name: 'spawn-npcs', label: 'Aldeões', isDedicatedOnly: true, hint: 'Desligar apaga os aldeões que já existem' },
  { name: 'allow-nether', label: 'Nether', isDedicatedOnly: true, hint: 'Portais levam ao Nether' },
  { name: 'enable-command-block', label: 'Blocos de comando', isDedicatedOnly: true, hint: 'Permite que blocos de comando funcionem' },
  { name: 'force-gamemode', label: 'Forçar modo ao entrar', isDedicatedOnly: true, hint: 'Quem entra volta ao modo de jogo do mundo' }
]

export const DISTANCE_ROWS: PropertyRow[] = [
  { name: 'entity-broadcast-range-percentage', label: 'Alcance para ver mobs', hint: 'De que distância mobs e jogadores aparecem', options: numbers([50, 75, 100, 150, 200], (percent) => `${percent}%`) }
]

export const SYSTEM_ROWS: PropertyRow[] = [
  {
    name: 'network-compression-threshold',
    label: 'Comprimir a rede',
    hint: 'Comprimir usa menos internet e mais processador',
    options: [{ value: DISABLED_PROPERTY, label: 'Nunca' }, ...numbers([64, 128, 256, 512, 1024], (bytes) => `Acima de ${bytes} bytes`)]
  },
  {
    name: 'max-tick-time',
    label: 'Fechar se travar por',
    hint: 'Fecha o servidor se ele congelar por esse tempo',
    options: [...[1, 5, 10].map((minutes) => ({ value: String(minutes * MS_PER_MINUTE), label: `${minutes} min` })), { value: DISABLED_PROPERTY, label: 'Nunca fechar' }]
  },
  { name: 'sync-chunk-writes', label: 'Gravação segura', hint: 'Protege o mapa em queda de luz, mas grava mais devagar' }
]
