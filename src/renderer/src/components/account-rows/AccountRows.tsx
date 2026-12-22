import { faGithub, faGoogleDrive } from '@fortawesome/free-brands-svg-icons'
import { faRightLeft } from '@fortawesome/free-solid-svg-icons'
import type { LocalProfile, StorageKind } from '../../../../shared/contract'
import { isDriveOffered } from '../../../../shared/google-oauth-app'
import { accountOfKind } from '../../../../shared/storage-account'
import { ActionRow } from '../action-row/ActionRow'
import { Avatar } from '../avatar/Avatar'
import { InfoRow } from '../info-row/InfoRow'
import { ListGroup } from '../list-group/ListGroup'

const ACCOUNTS = [
  { kind: 'github', title: 'Conta do GitHub', loginLabel: 'Entrar com o GitHub', icon: faGithub },
  { kind: 'google-drive', title: 'Conta do Google', loginLabel: 'Entrar com o Google', icon: faGoogleDrive }
] as const

interface AccountRowsProps {
  profile: LocalProfile
  isDisabled: boolean
  onSwitch: (kind: StorageKind) => void
  onRequestLogin: (kind: StorageKind) => void
}

export function AccountRows({ profile, isDisabled, onSwitch, onRequestLogin }: AccountRowsProps) {
  return ACCOUNTS.filter(({ kind }) => kind === 'github' || isDriveOffered).map(({ kind, title, loginLabel, icon }) => {
    const account = accountOfKind(profile, kind)
    return (
      <ListGroup key={kind} title={title}>
        {account ? (
          <>
            <InfoRow leading={<Avatar login={account.login} isGitHubPhoto />} label={account.login} />
            <ActionRow label="Trocar de conta" icon={faRightLeft} isDisabled={isDisabled} onClick={() => onSwitch(kind)} />
          </>
        ) : (
          <ActionRow label={loginLabel} icon={icon} isDisabled={isDisabled} onClick={() => onRequestLogin(kind)} />
        )}
      </ListGroup>
    )
  })
}
