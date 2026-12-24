import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import type { Group } from '../../../../shared/contract'
import { NewServerHome } from './NewServerHome'
import type { DraftStage, ServerDraft } from './use-server-draft'

vi.mock('../../app/glub-glub-host', () => ({ hostApi: {} }))
vi.mock('../../components/server-status/server-asleep-path', () => ({ getServerAsleepPath: () => '' }))
vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) })

const activeGroup = { owner: 'ana', name: 'Novo-servidor' } as Group
const render = (stage: DraftStage, onChooseWorld?: () => void) => {
  const draft = { stage, name: 'Novo servidor', isNamed: false, canCreate: true, groupInfo: { repo: activeGroup } } as unknown as ServerDraft
  return renderToStaticMarkup(<NewServerHome draft={draft} activeGroup={activeGroup} onCancel={vi.fn()} onChooseWorld={onChooseWorld} />)
}

it('starts as a field with the name and the two ways out, with nothing said on the card', () => {
  const html = render('editing')
  expect(html).toMatch(/server-hero"[^>]*data-field/)
  expect(html).toMatch(/<input[^>]*value="Novo servidor"/)
  expect(html).toContain('Salvar')
  expect(html).toContain('Cancelar')
  expect(html).toMatch(/server-hero-feedback[^>]*><span[^>]*><\/span>/)
})

it('opens into the card of the server and ends as it looks when off, under the name it got', () => {
  expect(render('creating')).toContain('Criando')
  expect(render('creating')).not.toContain('data-field')
  expect(render('created')).toContain('Criado')
  const settled = render('settled')
  for (const text of ['Desligado', 'Novo-servidor', 'Ligar Servidor', 'Abrir LAN']) expect(settled).toContain(text)
})

it('goes through the world before it can be saved', () => {
  const html = render('editing', vi.fn())
  expect(html).toContain('Escolher mundo')
  expect(html).not.toContain('Salvar')
})
