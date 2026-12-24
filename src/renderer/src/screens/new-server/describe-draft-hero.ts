import { faCircleCheck, faSpinner } from '@fortawesome/free-solid-svg-icons'
import { CHECKING_SYNC_STATUS, IDLE_SESSION_STATUS } from '../../../../shared/initial-states'
import { describeServerHero, type ServerHeroView } from '../../components/server-status/describe-server-hero'
import type { DraftStage } from './use-server-draft'

/** Exactly what the server shows while it is off, so its own screen takes over unnoticed. */
const SETTLED = describeServerHero(IDLE_SESSION_STATUS, CHECKING_SYNC_STATUS)
const CREATING: ServerHeroView = { ...SETTLED, feedback: 'Criando', icon: faSpinner, isStopped: false, isSpinning: true, tone: 'accent' }

export const DRAFT_HERO: Record<DraftStage, ServerHeroView> = {
  editing: { ...CREATING, feedback: '', isSpinning: false },
  creating: CREATING,
  created: { ...CREATING, feedback: 'Criado', icon: faCircleCheck, isSpinning: false },
  settled: SETTLED
}
