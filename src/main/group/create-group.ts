import type { CreateGroupRequest } from '../../shared/contract'

export async function createGroup(request: CreateGroupRequest): Promise<void> {
  throw new Error('createGroup pendente')
}

export async function verifyGroupAccess(invite: CreateGroupRequest['invite']): Promise<void> {
  throw new Error('verifyGroupAccess pendente')
}
