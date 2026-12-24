import { faCubes, faPlus, faPuzzlePiece, faXmark } from '@fortawesome/free-solid-svg-icons'
import { hostApi } from '../../app/glub-glub-host'
import { ActionRow } from '../../components/action-row/ActionRow'
import { Button } from '../../components/button/Button'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { InfoRow } from '../../components/info-row/InfoRow'
import { ListGroup } from '../../components/list-group/ListGroup'
import { Screen } from '../../components/screen/Screen'
import { INSTALLED_PACKS_KEY } from '../../hooks/cache-keys'
import { useLoadedValue } from '../../hooks/use-loaded-value'
import type { ServerDraft } from './use-server-draft'

const loadInstalledPacks = () => hostApi.listInstalledPacks()

/** They go up when the server is saved. Which side each runs on is chosen after that, with the mods already read. */
export function NewServerMods({ draft: { mods, addPack, pickMods, dropMod, isReadingMods, modsError } }: { draft: ServerDraft }) {
  const { value: packs = [], errorMessage } = useLoadedValue(loadInstalledPacks, { cacheKey: INSTALLED_PACKS_KEY })
  const hasPack = mods.some(({ isPack }) => isPack)
  return (
    <Screen page={{ title: 'Mods', icon: faPuzzlePiece, summary: mods.length === 0 ? 'Sem mods' : mods.length === 1 ? '1 escolhido' : `${mods.length} escolhidos` }}>
      <ListGroup title="No servidor" isPlain>
        {mods.length === 0 && <InfoRow label="Sem mods" />}
        {mods.map(({ path, name, isPack }) => (
          <ActionRow key={path} label={name} hint="Tira da lista" icon={isPack ? faCubes : faPuzzlePiece} trailingIcon={faXmark} onClick={() => dropMod(path)} />
        ))}
      </ListGroup>
      <Button label="Adicionar mod" hint="Escolhe arquivos de mod deste PC" icon={faPlus} isBusy={isReadingMods} onClick={pickMods} />
      {!hasPack && packs.length > 0 && (
        <ListGroup title="Modpacks deste PC" isPlain>
          {packs.map((pack) => (
            <ActionRow key={pack.folder} label={pack.name} hint="Põe este modpack no servidor" icon={faCubes} trailingIcon={faPlus} isDisabled={isReadingMods} onClick={() => addPack(pack)} />
          ))}
        </ListGroup>
      )}
      <ErrorMessage message={modsError ?? errorMessage} />
    </Screen>
  )
}
