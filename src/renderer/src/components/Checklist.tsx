import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import {
  faChevronRight,
  faCircleCheck,
  faCircleExclamation,
  faCircleXmark,
  faSpinner
} from '@fortawesome/free-solid-svg-icons'
import type { CheckId, CheckItem, CheckState } from '../../../shared/contract'
import { mineServer } from '../mine-server'
import { ActionRow } from './ActionRow'
import { Group } from './Group'

const VISIBLE_CHECKS: Partial<Record<CheckId, string>> = {
  radmin: 'Radmin',
  java: 'Java',
  group: 'Grupo'
}

const STATE_ICON: Record<CheckState, IconDefinition> = {
  ok: faCircleCheck,
  missing: faCircleExclamation,
  working: faSpinner,
  error: faCircleXmark
}

export function Checklist({ checks }: { checks: CheckItem[] }) {
  const visibleChecks = checks.filter((check) => check.id in VISIBLE_CHECKS)
  const canOpenRadmin = (check: CheckItem): boolean => check.id === 'radmin' && check.state !== 'ok'
  return (
    <Group title="Verificações">
      {visibleChecks.map((check) => (
        <ActionRow
          key={check.id}
          label={VISIBLE_CHECKS[check.id]!}
          value={check.detail}
          icon={STATE_ICON[check.state]}
          iconTone={`tone-${check.state}`}
          isSpinning={check.state === 'working'}
          trailingIcon={canOpenRadmin(check) ? faChevronRight : undefined}
          onClick={canOpenRadmin(check) ? () => void mineServer.openRadmin() : undefined}
        />
      ))}
    </Group>
  )
}
