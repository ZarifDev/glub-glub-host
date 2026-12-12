import { Notification } from 'electron'

const BODY = 'Feche e abra o Minecraft para usar.'

export const notifyModsChanged = (groupName: string): void => new Notification({ title: `${groupName}: mods novos`, body: BODY }).show()
