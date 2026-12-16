import { expect, it } from 'vitest'
import { describeServerHero } from '../../components/server-status/describe-server-hero'
import { describeLocalTransfer } from '../../components/server-status/local-transfer'
import { isPreviewTransfer, PREVIEW_STATES, previewSnapshot } from './preview-states'

it.each(PREVIEW_STATES)('passes the $value preview through the real status presentation', ({ value }) => {
  const { status, sync } = previewSnapshot(value, 'Ana', '2026-12-16T12:00:00Z', 0.5)
  const view = describeServerHero(status, sync)
  expect(view.feedback.length).toBeGreaterThan(0)
  expect(Boolean(describeLocalTransfer(status, sync))).toBe(isPreviewTransfer(value))
  if (isPreviewTransfer(value)) expect(view.fraction).toBe(0.5)
})

it('presents the missing Minecraft folder as an error with the folder picker recovery', () => {
  const { status, sync } = previewSnapshot('missing-minecraft', 'Ana', '2026-12-16T12:00:00Z', 0)
  expect(status.recovery).toBe('choose-minecraft-folder')
  expect(describeServerHero(status, sync)).toMatchObject({
    feedback: 'Pasta do Minecraft não encontrada',
    tone: 'danger',
    icon: { iconName: 'folder' },
    cutout: { iconName: 'xmark' }
  })
})
