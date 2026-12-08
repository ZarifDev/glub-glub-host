import { faCheck, faChevronRight, faCircle, faKey, faNetworkWired, faPlus } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import type { NearbyGroup } from '../../../shared/contract'
import { ActionRow } from '../components/ActionRow'
import { Button } from '../components/Button'
import { ErrorText } from '../components/ErrorText'
import { Group } from '../components/Group'
import { useAsyncAction } from '../hooks/use-async-action'
import { useSubscription } from '../hooks/use-subscription'
import { mineServer } from '../mine-server'

const NO_NEARBY_GROUPS: NearbyGroup[] = []

interface ChooseGroupScreenProps {
  onChooseCode: () => void
  onChooseCreate: () => void
}

const groupKey = ({ invite }: NearbyGroup): string => `${invite.owner}/${invite.repo}`

export function ChooseGroupScreen({ onChooseCode, onChooseCreate }: ChooseGroupScreenProps) {
  const nearbyGroups = useSubscription(mineServer.onNearbyGroups, NO_NEARBY_GROUPS)
  const [selectedKey, setSelectedKey] = useState<string>()
  const { isBusy, errorMessage, run } = useAsyncAction()

  const selectedGroup = nearbyGroups.find((group) => groupKey(group) === selectedKey)
  const requestJoin = () => run(() => mineServer.requestJoin(selectedGroup!.invite))

  return (
    <main className="screen">
      <h1 className="title">Seu grupo</h1>
      <Group title="Grupos na rede">
        {nearbyGroups.length === 0 ? (
          <ActionRow label="Conecte-se à rede do Radmin para ver grupos" icon={faNetworkWired} />
        ) : (
          nearbyGroups.map((group) => (
            <ActionRow
              key={groupKey(group)}
              label={group.invite.repo}
              value={group.announcedBy}
              icon={faCircle}
              iconTone={group.isOwnerOnline ? 'tone-ok' : 'tone-muted'}
              trailingIcon={groupKey(group) === selectedKey ? faCheck : undefined}
              onClick={() => setSelectedKey(groupKey(group))}
            />
          ))
        )}
      </Group>
      {selectedGroup && <Button label="Pedir para entrar" isDisabled={isBusy} onClick={requestJoin} />}
      <ErrorText message={errorMessage} />
      <Group>
        <ActionRow label="Usar código" icon={faKey} trailingIcon={faChevronRight} onClick={onChooseCode} />
        <ActionRow label="Criar grupo" icon={faPlus} trailingIcon={faChevronRight} onClick={onChooseCreate} />
      </Group>
    </main>
  )
}
