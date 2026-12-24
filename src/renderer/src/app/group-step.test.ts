import { expect, it } from 'vitest'
import { stepIn } from './group-step'

it('stays on the creation while the new group shows up, and leaves the other steps with their group', () => {
  expect(stepIn({ step: 'create' }, 'ana/novo')).toBe('create')
  expect(stepIn({ groupKey: 'ana/antigo', step: 'create' }, 'ana/novo')).toBe('create')
  expect(stepIn({ groupKey: 'ana/antigo', step: 'code' }, 'ana/antigo')).toBe('code')
  expect(stepIn({ groupKey: 'ana/antigo', step: 'code' }, 'ana/novo')).toBeUndefined()
  expect(stepIn({}, undefined)).toBeUndefined()
})
