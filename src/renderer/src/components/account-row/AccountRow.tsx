import { Avatar } from '../avatar/Avatar'
import { ListRow } from '../list-row/ListRow'

interface AccountRowProps {
  login: string
  isDisabled: boolean
  onSwitchAccount: () => void
}

export function AccountRow({ login, isDisabled, onSwitchAccount }: AccountRowProps) {
  return (
    <ListRow
      leading={<Avatar login={login} />}
      label={login}
      action="Trocar de conta"
      isDisabled={isDisabled}
      onClick={onSwitchAccount}
    />
  )
}
