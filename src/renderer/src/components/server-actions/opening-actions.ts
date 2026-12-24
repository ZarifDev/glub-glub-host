import { faNetworkWired, faPowerOff } from '@fortawesome/free-solid-svg-icons'

/** The two ways to open a server that is off. */
export const START_SERVER = { label: 'Ligar Servidor', hint: 'Abre o servidor separado do seu jogo', icon: faPowerOff, variant: 'success' } as const
export const OPEN_LAN = { label: 'Abrir LAN', hint: 'Abre o mundo pelo seu Minecraft', icon: faNetworkWired, variant: 'success-secondary' } as const
