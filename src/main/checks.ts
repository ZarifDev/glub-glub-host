import type { CheckItem, LocalProfile, SessionStatus } from '../shared/contract'
import { isJavaDownloaded } from './setup/java-runtime'
import { ensureRadminService, findRadminIp, isRadminInstalled } from './setup/radmin'

async function checkRadmin(): Promise<CheckItem> {
  if (!isRadminInstalled()) return { id: 'radmin', state: 'missing', detail: 'Não instalado' }
  const serviceDetail = await ensureRadminService()
  const ip = await findRadminIp()
  if (ip) return { id: 'radmin', state: 'ok', detail: ip }
  return { id: 'radmin', state: 'missing', detail: serviceDetail ?? 'Sem rede' }
}

async function checkJava(): Promise<CheckItem> {
  if (await isJavaDownloaded()) return { id: 'java', state: 'ok' }
  return { id: 'java', state: 'missing', detail: 'Baixa ao jogar' }
}

function checkGroup(profile: LocalProfile): CheckItem {
  if (profile.invite) return { id: 'group', state: 'ok', detail: `${profile.invite.owner}/${profile.invite.repo}` }
  return { id: 'group', state: 'missing', detail: 'Sem grupo' }
}

function checkServer(status: SessionStatus): CheckItem {
  if (status.phase === 'hosting') return { id: 'server', state: 'ok', detail: 'Rodando' }
  if (status.phase === 'error') return { id: 'server', state: 'error', detail: status.message }
  return { id: 'server', state: 'missing', detail: 'Parado' }
}

export async function runChecks(profile: LocalProfile, status: SessionStatus): Promise<CheckItem[]> {
  return [await checkRadmin(), await checkJava(), checkGroup(profile), checkServer(status)]
}
