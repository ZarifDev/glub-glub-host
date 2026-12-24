import { faTrash } from '@fortawesome/free-solid-svg-icons'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { Button } from './Button'

it('counts down in the place of its icon, which only shows at the end', () => {
  const counting = renderToStaticMarkup(<Button label="Excluir" icon={faTrash} countdown={5} isDisabled />)
  expect(counting).toMatch(/class="button-icon"[^>]*><span class="button-countdown">5<\/span><\/span><span class="button-label/)
  expect(counting).not.toContain('<svg')
  const open = renderToStaticMarkup(<Button label="Excluir" icon={faTrash} countdown={0} />)
  expect(open).toContain('<svg')
  expect(open).not.toContain('button-countdown')
})
