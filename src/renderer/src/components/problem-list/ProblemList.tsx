import type { CheckId, CheckItem } from '../../../../shared/contract'
import { ListGroup } from '../list-group/ListGroup'
import { RecoveryRow } from '../recovery-row/RecoveryRow'

const PROBLEM_TITLES: Record<CheckId, string> = {
  radmin: 'Radmin desligado',
  minecraft: 'Pasta do Minecraft não encontrada',
  internet: 'Sem conexão com o GitHub'
}

export function describeCheckProblem(check: CheckItem): string {
  if (check.recovery === 'install-radmin') return 'Radmin não instalado'
  return PROBLEM_TITLES[check.id]
}

interface ProblemListProps {
  checks: CheckItem[]
  onRetry: () => void
}

export function ProblemList({ checks, onRetry }: ProblemListProps) {
  const problems = checks.filter((check) => check.state === 'missing')
  if (problems.length === 0) return null
  return (
    <div className="motion-reveal">
      <ListGroup title="Atenção">
        {problems.map((check) => (
          <RecoveryRow key={check.id} message={describeCheckProblem(check)} recovery={check.recovery} onRetry={onRetry} />
        ))}
      </ListGroup>
    </div>
  )
}
