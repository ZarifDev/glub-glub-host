import type { CheckItem } from '../../shared/contract'
import { findRadminIp, isRadminInstalled } from './radmin'

const INTERNET_PROBE_URL = 'https://api.github.com'
const INTERNET_PROBE_TIMEOUT_MS = 5_000
const NOT_INSTALLED_DETAIL = 'Não instalado'
const NO_NETWORK_DETAIL = 'Sem rede'
const NOT_FOUND_DETAIL = 'Não encontrado'
const OFFLINE_DETAIL = 'Sem conexão'

async function checkRadmin(): Promise<CheckItem> {
  if (!(await isRadminInstalled())) {
    return { id: 'radmin', state: 'missing', detail: NOT_INSTALLED_DETAIL, recovery: 'install-radmin' }
  }
  const ip = findRadminIp()
  if (ip) return { id: 'radmin', state: 'ok', detail: ip }
  return { id: 'radmin', state: 'missing', detail: NO_NETWORK_DETAIL, recovery: 'open-radmin' }
}

async function checkMinecraft(findSavesDir: () => Promise<string | undefined>): Promise<CheckItem> {
  if (await findSavesDir()) return { id: 'minecraft', state: 'ok' }
  return { id: 'minecraft', state: 'missing', detail: NOT_FOUND_DETAIL, recovery: 'choose-minecraft-folder' }
}

async function checkInternet(): Promise<CheckItem> {
  try {
    await fetch(INTERNET_PROBE_URL, { method: 'HEAD', signal: AbortSignal.timeout(INTERNET_PROBE_TIMEOUT_MS) })
    return { id: 'internet', state: 'ok' }
  } catch (error) {
    console.warn('Sem internet', error)
    return { id: 'internet', state: 'missing', detail: OFFLINE_DETAIL, recovery: 'retry' }
  }
}

export const runChecks = (findSavesDir: () => Promise<string | undefined>): Promise<CheckItem[]> =>
  Promise.all([checkRadmin(), checkMinecraft(findSavesDir), checkInternet()])
