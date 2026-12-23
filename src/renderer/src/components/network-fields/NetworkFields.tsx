import { useState } from 'react'
import type { Group } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import { ErrorMessage } from '../error-message/ErrorMessage'
import './network-fields.css'
import { NetworkRow } from './NetworkRow'

const HIDDEN_CHARACTER = '•'
const NO_NETWORK_LABEL = 'Sem rede'

type NetworkField = 'network' | 'password'

interface NetworkFieldsProps {
  group: Group
  isEditable: boolean
  isEditDisabled?: boolean
  onSaved: () => void
}

export function NetworkFields({ group, isEditable, isEditDisabled, onSaved }: NetworkFieldsProps) {
  const [editingField, setEditingField] = useState<NetworkField>()
  const [draft, setDraft] = useState('')
  const { isBusy, errorMessage, run } = useAsyncAction()

  const rows = [
    { field: 'network', label: 'Rede', value: group.radminNetwork, shown: group.radminNetwork || NO_NETWORK_LABEL },
    { field: 'password', label: 'Senha', value: group.radminPassword, shown: HIDDEN_CHARACTER.repeat(group.radminPassword.length) }
  ] as const

  const edit = (field: NetworkField, value: string) => {
    setDraft(value)
    setEditingField(field)
  }
  const cancel = () => setEditingField(undefined)
  const save = () => {
    // Enter still reaches the field while the previous save is on its way.
    if (isBusy) return
    const next = { network: group.radminNetwork, password: group.radminPassword }
    if (editingField === 'network') next.network = draft.trim()
    if (editingField === 'password') next.password = draft
    if (next.network === group.radminNetwork && next.password === group.radminPassword) return cancel()
    if (draft.trim() === '') return
    void run(async () => {
      await hostApi.updateRadmin(group, next.network, next.password)
      cancel()
      onSaved()
    })
  }

  const isRenaming = editingField === 'network' && group.radminNetwork !== '' && draft.trim() !== group.radminNetwork
  const note = isBusy ? 'Salvando' : isRenaming ? 'A rede antiga é excluída' : undefined

  return (
    <div className="network-fields">
      {rows.map((row) => (
        <NetworkRow
          key={row.field}
          {...row}
          draft={editingField === row.field ? draft : undefined}
          isBusy={isBusy}
          onDraft={setDraft}
          isEditDisabled={isEditDisabled || isBusy}
          onEdit={isEditable ? () => edit(row.field, row.value) : undefined}
          onSave={save}
          onCancel={cancel}
        />
      ))}
      {note && <p className="network-fields-note motion-reveal">{note}</p>}
      <ErrorMessage message={errorMessage} />
    </div>
  )
}
