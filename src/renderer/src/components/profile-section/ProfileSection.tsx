import { Button } from '../button/Button'
import { faCamera, faShirt, faTrash } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import type { LocalProfile, PhotoSource } from '../../../../shared/contract'
import { photoSourceOf, pictureOf } from '../../../../shared/picture'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import { ActionRow } from '../action-row/ActionRow'
import { Avatar } from '../avatar/Avatar'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { ListGroup } from '../list-group/ListGroup'
import { SelectRow } from '../select-row/SelectRow'
import './profile-section.css'

const SOURCE_LABELS: Record<PhotoSource, string> = { skin: 'Skin do Minecraft', github: 'GitHub', custom: 'Minha imagem' }

interface ProfileSectionProps {
  profile: LocalProfile
  login: string
}

export function ProfileSection({ profile, login }: ProfileSectionProps) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const sources: PhotoSource[] = ['skin', ...(profile.account ? (['github'] as const) : []), ...(profile.photo ? (['custom'] as const) : [])]
  return (
    <>
      <div className="profile-section">
        <button
          className="profile-photo"
          type="button"
          aria-label="Mudar foto"
          title="Mudar foto"
          disabled={isBusy}
          onMouseDown={skipMouseFocus}
          onClick={() => void run(() => hostApi.choosePhoto())}
        >
          <Avatar login={login} nick={profile.playerName} {...pictureOf(profile)} size="large" />
          <span className="profile-photo-hint">
            <FontAwesomeIcon icon={faCamera} />
          </span>
        </button>
        <span className="profile-nick">{profile.playerName || login}</span>
      </div>
      <ListGroup title="Perfil">
        <SelectRow
          label="Foto"
          hint="Imagem que os outros veem no app"
          value={photoSourceOf(profile)}
          options={sources.map((source) => ({ value: source, label: SOURCE_LABELS[source] }))}
          onChange={(source) => void run(() => hostApi.setPhotoSource(source as PhotoSource))}
        />
        <ActionRow label="Skin no jogo" hint="Skin que os outros veem no jogo, com o mod OfflineSkins" trailingIcon={faShirt} detail={profile.skin ? 'Trocar' : 'Escolher'} isDisabled={isBusy} onClick={() => void run(() => hostApi.chooseSkin())} />
      </ListGroup>
      {profile.skin && <Button label="Remover skin" hint="Tira a skin que você escolheu" variant="danger-secondary" icon={faTrash} isDisabled={isBusy} onClick={() => void run(() => hostApi.removeSkin())} />}
      <ErrorMessage message={errorMessage} />
    </>
  )
}
