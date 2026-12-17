import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { ProgressRing } from './ProgressRing'

it('renders a vector progress ring with a normalized path and percentage', () => {
  const html = renderToStaticMarkup(<ProgressRing isActive fraction={0.45}>Ícone</ProgressRing>)
  expect(html).toContain('<svg')
  expect(html.match(/<circle/g)).toHaveLength(2)
  expect(html).toContain('pathLength="1"')
  expect(html).toContain('aria-valuenow="45"')
  expect(html).toContain('--ring-fraction:0.45')
})

it('keeps unknown progress spinning and omits the ring when inactive', () => {
  const active = renderToStaticMarkup(<ProgressRing isActive>Ícone</ProgressRing>)
  expect(active).toContain('data-indeterminate="true"')
  expect(active).not.toContain('aria-valuenow')
  const inactive = renderToStaticMarkup(<ProgressRing isActive={false} fraction={1}>Ícone</ProgressRing>)
  expect(inactive).not.toContain('<svg')
  expect(inactive).toContain('Ícone')
})
