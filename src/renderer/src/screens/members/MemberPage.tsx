import { faRightFromBracket, faUserMinus } from '@fortawesome/free-solid-svg-icons'
import type { GroupMember } from '../../../../shared/contract'
import { ConfirmAction } from '../../components/confirm-action/ConfirmAction'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ListGroup } from '../../components/list-group/ListGroup'
import { Screen } from '../../components/screen/Screen'
import { ToggleRow } from '../../components/toggle-row/ToggleRow'
import { CommandAccessRow } from './CommandAccessRow'
import { describePresence, isPresent } from '../../components/member-menu/member-presence'
import { MemberPicture } from './MemberPicture'
import { useMemberActions, type MemberAccess } from '../../components/member-menu/use-member-actions'

interface MemberPageProps {
  member: GroupMember
  loginsInGame: string[]
  access: MemberAccess
  onRemoved: () => void
}

/** Everything that can be done with one person. */
export function MemberPage({ member, loginsInGame, access, onRemoved }: MemberPageProps) {
  const actions = useMemberActions(member, access)
  const remove = async () => {
    const drop = await actions.remove()
    if (!drop) return
    drop()
    onRemoved()
  }
  const picture = <MemberPicture member={member} isPresent={isPresent(member, loginsInGame)} size="large" />
  return (
    <Screen page={{ title: member.playerName ?? member.login, picture, summary: describePresence(member, loginsInGame) }}>
      <ListGroup title="Permissões">
        <CommandAccessRow access={member.commandAccess} isDisabled={!access.isOwner} onChange={actions.setCommandAccess} />
        {actions.canManage && <ToggleRow label="Operador" hint="Pode mudar mods, versão, regras e mundo" isOn={member.isOperator} onChange={actions.setOperator} />}
      </ListGroup>
      {(actions.canKick || actions.canManage) && (
        <ListGroup isPlain>
          {actions.canKick && (
            <ConfirmAction label="Expulsar do jogo" hint="Tira da partida. A pessoa pode voltar" icon={faRightFromBracket} warning={`${member.playerName ?? member.login} sai da partida e pode voltar.`} confirmLabel="Expulsar" isDisabled={actions.isBusy} onConfirm={actions.kick} />
          )}
          {actions.canManage && (
            <ConfirmAction label="Remover do servidor" hint="Tira o acesso da pessoa ao servidor" icon={faUserMinus} warning={actions.removalWarning} confirmLabel="Remover" isDisabled={!actions.canRemove} onConfirm={() => void remove()} />
          )}
        </ListGroup>
      )}
      <ErrorMessage message={actions.errorMessage} />
    </Screen>
  )
}
