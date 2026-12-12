import type { CheckId, CheckItem } from '../../../../shared/contract'
import { ListGroup } from '../list-group/ListGroup'
import { RecoveryRow } from '../recovery-row/RecoveryRow'

const PROBLEM_TITLES: Record<CheckId, string> = {
  radmin: 'Radmin desligado',
  minecraft: 'Minecraft não encontrado',
  internet: 'Sem internet'
}

interface ProblemListProps {
  checks: CheckItem[]
  onRetry: () => void
}

export function ProblemList({ checks, onRetry }: ProblemListProps) {
  const problems = checks.filter((check) => check.state === 'missing')
  if (problems.length === 0) return null
  return (
    <ListGroup title="Atenção">
      {problems.map((check) => (
        <RecoveryRow key={check.id} message={check.detail ?? PROBLEM_TITLES[check.id]} recovery={check.recovery} onRetry={onRetry} />
      ))}
    </ListGroup>
  )
}
