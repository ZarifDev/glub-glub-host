import type { GitHubAccount } from '../../../shared/contract'
import { InfoActionRow } from './InfoActionRow'

interface AccountRowProps {
  account: GitHubAccount
  isDisabled: boolean
  onLogout: () => void
}

export function AccountRow({ account, isDisabled, onLogout }: AccountRowProps) {
  return (
    <InfoActionRow
      leading={<img className="avatar" src={account.avatarUrl} alt="" />}
      label={account.login}
      actionLabel="Sair"
      isDisabled={isDisabled}
      onAction={onLogout}
    />
  )
}
