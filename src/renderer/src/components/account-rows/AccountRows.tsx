import { faRightLeft } from '@fortawesome/free-solid-svg-icons'
import { faGithub, faGoogleDrive } from '@fortawesome/free-brands-svg-icons'
import type { LocalProfile, StorageKind } from '../../../../shared/contract'
import { isDriveOffered } from '../../../../shared/google-oauth-app'
import { accountOfKind } from '../../../../shared/storage-account'
import { ActionRow } from '../action-row/ActionRow'
import { ListGroup } from '../list-group/ListGroup'

const ACCOUNTS = [
  { kind: 'github', loginLabel: 'Entrar com o GitHub', icon: faGithub },
  { kind: 'google-drive', loginLabel: 'Entrar com o Google', icon: faGoogleDrive }
] as const

interface AccountRowsProps {
  profile: LocalProfile
  isDisabled: boolean
  onRequestLogin: (kind: StorageKind) => void
}

export function AccountRows({ profile, isDisabled, onRequestLogin }: AccountRowsProps) {
  return (
    <ListGroup title="Contas">
      {ACCOUNTS.map(({ kind, loginLabel, icon }) => {
        const isSoon = kind === 'google-drive' && !isDriveOffered
        const login = accountOfKind(profile, kind)?.login
        return (
          <ActionRow
            key={kind}
            label={login ?? loginLabel}
            hint={login && 'Entra com outra conta'}
            detail={isSoon ? 'Em breve' : login && 'Trocar'}
            icon={icon}
            trailingIcon={login ? faRightLeft : undefined}
            isDisabled={isDisabled || isSoon}
            onClick={() => onRequestLogin(kind)}
          />
        )
      })}
    </ListGroup>
  )
}
