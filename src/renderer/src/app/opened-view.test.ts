import { expect, it } from 'vitest'
import { openView, type OpenedView } from './opened-view'

const world: OpenedView = { groupKey: 'ana/mundo', view: 'world' }
const member: OpenedView = { groupKey: 'bia/ilha', view: 'members', memberLogin: 'bia' }

it('keeps the view on screen while another server is on its way', () => {
  expect(openView([world], 'ana/mundo', member)).toEqual([world, member])
})

it('replaces the view of the same server and drops the ones left behind', () => {
  expect(openView([world, member], 'bia/ilha', { ...member, memberLogin: undefined })).toEqual([{ ...member, memberLogin: undefined }])
})
