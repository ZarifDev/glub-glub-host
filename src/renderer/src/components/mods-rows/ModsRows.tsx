import { faCheck, faCubes, faPlus, faPuzzlePiece, faXmark } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import type { GroupInfoState } from '../../hooks/use-group-info'
import { useGroupMods } from '../../hooks/use-group-mods'
import { ActionRow } from '../action-row/ActionRow'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { InfoRow } from '../info-row/InfoRow'
import { ListGroup } from '../list-group/ListGroup'
import { LoadedContent } from '../loaded-content/LoadedContent'
import { ModsUpdateRow } from '../mods-update-row/ModsUpdateRow'
import { RemovableRow } from '../removable-row/RemovableRow'
import { Spinner } from '../spinner/Spinner'
import { TransferBar } from '../transfer-bar/TransferBar'

const UNNAMED_PACK_LABEL = 'Modpack'
const SENDING_LABEL = 'Enviando'

const SentMark = () => (
  <span className="tone-success">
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
          <ListGroup>
            {!group.hasPack && added.length === 0 && sending.length === 0 && group.pending.length === 0 && <InfoRow label="Sem mods" />}
            {mods && group.hasPack && (
              <RemovableRow
                name={mods.name ?? UNNAMED_PACK_LABEL}
                detail={group.wasSent(mods.name) ? <SentMark /> : `${mods.count} mods`}
                icon={faCubes}
                tone="accent"
                confirmLabel="Tirar"
                warning="O modpack sai do servidor para todos."
                isDisabled={isLocked}
                onRemove={canEdit ? () => void group.removePack() : undefined}
              />
            )}
            {added.map((mod) => (
              <RemovableRow
                key={mod.sha1}
                name={mod.name}
                detail={group.wasSent(mod.sha1) ? <SentMark /> : undefined}
                icon={faPuzzlePiece}
                tone="muted"
                confirmLabel="Tirar"
                warning="O mod sai do servidor para todos."
                isDisabled={isLocked}
                onRemove={canEdit ? () => void group.removeMod(mod.sha1) : undefined}
                mark={canEdit ? { label: 'Client-side', isOn: mod.isGameOnly, onChange: (isOn) => void group.setGameOnly(mod.sha1, isOn) } : undefined}
              />
            ))}
            {group.pending.map((mod) => (
              <RemovableRow
                key={mod.path}
                name={mod.name}
                detail={
                  <span className={mod.error ? 'tone-danger' : 'tone-warning'} title={mod.error ?? 'Vai quando o servidor fechar'}>
                    {mod.error ?? 'Pendente'}
                  </span>
                }
                icon={faPuzzlePiece}
                tone="muted"
                confirmLabel="Tirar"
                warning="O mod deixa a fila e não vai para o servidor."
                isDisabled={false}
                onRemove={() => void group.removePending(mod.path)}
              />
            ))}
            {sending.map((name) => (
              <InfoRow key={name} label={name} value={SENDING_LABEL} leading={<Spinner />} />
            ))}
            {progress && progress.totalBytes > 0 && <TransferBar progress={progress} />}
            {canEdit && group.cancelUpload && <ActionRow label="Cancelar envio" icon={faXmark} tone="danger" onClick={group.cancelUpload} />}
            {canEdit && !isDisabled && <ModsUpdateRow revision={group.revision} onApplied={group.reload} />}
            {canEdit && <ActionRow label="Adicionar" detail="Mod ou modpack" icon={faPlus} isBusy={group.isPicking} isDisabled={isAddingLocked} onClick={() => void group.pickFiles()} />}
          </ListGroup>
          <LoadedContent value={isOfferingPacks ? packs : undefined}>
            {(offered) => (
              <ListGroup title="Modpacks deste PC">
                {offered.map((pack) => (
                  <ActionRow key={pack.folder} label={pack.name} icon={faCubes} trailingIcon={faPlus} isDisabled={isLocked} onClick={() => void group.addPack(pack)} />
                ))}
              </ListGroup>
            )}
          </LoadedContent>
          <ErrorMessage message={group.errorMessage} />
          <LoadedContent value={canEdit && outside.length > 0 ? outside : undefined}>
            {(found) => (
              <ListGroup title="Fora do servidor">
                {found.map((mod) => (
                  <ActionRow key={mod.path} label={mod.name} icon={faPuzzlePiece} tone="muted" trailingIcon={faPlus} isDisabled={isAddingLocked} onClick={() => void group.addPcMod(mod)} />
                ))}
              </ListGroup>
            )}
          </LoadedContent>
        </>
      )}
    </LoadedContent>
  )
}
