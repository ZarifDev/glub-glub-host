import { faCheck, faCubes, faPlus, faPuzzlePiece } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { repoKey } from '../../../../shared/world-repo'
import type { GroupInfoState } from '../../hooks/use-group-info'
import { useGroupMods } from '../../hooks/use-group-mods'
import { ActionRow } from '../action-row/ActionRow'
import { Button } from '../button/Button'
import { IconBadge } from '../icon-badge/IconBadge'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { InfoRow } from '../info-row/InfoRow'
import { ListGroup } from '../list-group/ListGroup'
import { LoadedContent } from '../loaded-content/LoadedContent'
import { ModsUpdateButton } from '../mods-update-button/ModsUpdateButton'
import { RemovableRow } from '../removable-row/RemovableRow'
import { Spinner } from '../spinner/Spinner'
import { TransferBar } from '../transfer-bar/TransferBar'
import { ModSideRow } from './ModSideRow'

const UNNAMED_PACK_LABEL = 'Modpack'
const SENDING_LABEL = 'Enviando'

const SentMark = () => (
  <span className="tone-success motion-reveal">
    <FontAwesomeIcon icon={faCheck} /> Enviado
  </span>
)

interface ModsRowsProps {
  groupInfo: GroupInfoState
  canEdit: boolean
  isDisabled: boolean
}

/** One list for everything the group plays with: the pack and the mods added one by one. */
export function ModsRows({ groupInfo, canEdit, isDisabled }: ModsRowsProps) {
  const group = useGroupMods(groupInfo, canEdit)
  const { mods, added, sending, outside, packs, progress } = group
  const isLocked = isDisabled || group.isLocked
  // Adding stays open with the server running: the files wait as pending.
  const isAddingLocked = group.isLocked
  // Only a group with nothing yet is offered what this PC already has; after that, one button does it all.
  const isOfferingPacks = canEdit && group.isLoaded && mods === undefined && sending.length === 0 && packs.length > 0

  return (
    <LoadedContent value={groupInfo.info} errorMessage={group.errorMessage}>
      {() => (
        <>
          <ListGroup title="No servidor" isPlain>
            {!group.hasPack && added.length === 0 && sending.length === 0 && group.pending.length === 0 && <InfoRow label="Sem mods" />}
            {mods && group.hasPack && canEdit && (
              <ModSideRow
                removalKey={`${repoKey(groupInfo.repo)}/pack`}
                name={mods.name ?? UNNAMED_PACK_LABEL}
                icon={faCubes}
                warning="O modpack sai do servidor para todos."
                note={group.wasSent(mods.name) ? <SentMark /> : undefined}
                isGameOnly={mods.isPackGameOnly}
                isDisabled={isLocked}
                onSideChange={(isGameOnly) => void group.setPackGameOnly(isGameOnly)}
                onRemove={group.removePack}
              />
            )}
            {mods && group.hasPack && !canEdit && <InfoRow label={mods.name ?? UNNAMED_PACK_LABEL} leading={<IconBadge icon={faCubes} tone="accent" size="row" />} />}
            {added.map((mod) =>
              canEdit ? (
                <ModSideRow
                  key={mod.sha1}
                  removalKey={`${repoKey(groupInfo.repo)}/${mod.sha1}`}
                  name={mod.name}
                  icon={faPuzzlePiece}
                  warning="O mod sai do servidor para todos."
                  note={group.wasSent(mod.sha1) ? <SentMark /> : undefined}
                  isGameOnly={mod.isGameOnly}
                  isDisabled={isLocked}
                  onSideChange={(isGameOnly) => void group.setGameOnly(mod.sha1, isGameOnly)}
                  onRemove={() => group.removeMod(mod.sha1)}
                />
              ) : (
                <InfoRow key={mod.sha1} label={mod.name} leading={<IconBadge icon={faPuzzlePiece} tone="accent" size="row" />} />
              )
            )}
            {group.pending.map((mod) => (
              <RemovableRow
                key={mod.path}
                removalKey={mod.path}
                name={mod.name}
                detail={
                  <span className={mod.error ? 'tone-danger' : 'tone-warning'} title={mod.error}>
                    {mod.error ?? 'Pendente'}
                  </span>
                }
                icon={faPuzzlePiece}
                tone="accent"
                confirmLabel="Remover"
                warning="O mod sai da fila."
                isDisabled={false}
                onRemove={() => group.removePending(mod.path)}
              />
            ))}
            {sending.map((name) => (
              <InfoRow key={name} label={name} value={SENDING_LABEL} leading={<Spinner />} />
            ))}
            {progress && progress.totalBytes > 0 && <TransferBar progress={progress} />}
          </ListGroup>
          {canEdit && (
            <>
              {group.cancelUpload && <Button label="Cancelar envio" hint="Para de enviar os mods" variant="danger-secondary" onClick={group.cancelUpload} />}
              {!isDisabled && <ModsUpdateButton revision={group.revision} onApplied={group.reload} />}
              <Button label="Adicionar mod" hint="Escolhe arquivos de mod deste PC" icon={faPlus} isBusy={group.isPicking} isDisabled={isAddingLocked} onClick={() => void group.pickFiles()} />
            </>
          )}
          <LoadedContent value={isOfferingPacks ? packs : undefined}>
            {(offered) => (
              <ListGroup title="Modpacks deste PC" isPlain>
                {offered.map((pack) => (
                  <ActionRow key={pack.folder} label={pack.name} hint="Põe este modpack no servidor" icon={faCubes} trailingIcon={faPlus} isDisabled={isLocked} onClick={() => void group.addPack(pack)} />
                ))}
              </ListGroup>
            )}
          </LoadedContent>
          <ErrorMessage message={group.errorMessage} />
          <LoadedContent value={canEdit && outside.length > 0 ? outside : undefined}>
            {(found) => (
              <ListGroup title="Fora do servidor" isPlain>
                {found.map((mod) => (
                  <ActionRow key={mod.path} label={mod.name} hint="Põe este mod no servidor" icon={faPuzzlePiece} trailingIcon={faPlus} isDisabled={isAddingLocked} onClick={() => void group.addPcMod(mod)} />
                ))}
              </ListGroup>
            )}
          </LoadedContent>
        </>
      )}
    </LoadedContent>
  )
}
