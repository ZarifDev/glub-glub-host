import { expect, it } from 'vitest'
import { describeServerHero } from '../../components/server-status/describe-server-hero'
import { describeLocalTransfer } from '../../components/server-status/local-transfer'
import type { ServerGlowState } from '../../components/server-status/server-glow-states'
import { canPreviewSession, isPreviewTransfer, PREVIEW_STATES, previewSnapshot, type PreviewState } from './preview-states'

const EXPECTED_GLOW_STATES: Record<PreviewState, ServerGlowState> = {
  idle: 'idle',
  checking: 'preparing',
  downloading: 'downloading',
  starting: 'starting',
  'lan-waiting': 'starting',
  hosting: 'open',
  lan: 'open',
  remote: 'open',
  stopping: 'stopping',
  backup: 'backup',
  saving: 'uploading',
  'sync-download': 'downloading',
  'sync-upload': 'uploading',
  lookup: 'lookup',
  unavailable: 'unavailable',
  'missing-minecraft': 'error',
  error: 'error'
}

it.each(PREVIEW_STATES)('passes the $value preview through the real status presentation', ({ value }) => {
  const { status, sync } = previewSnapshot(value, 'Ana', '2026-12-16T12:00:00Z', 0.5)
  const view = describeServerHero(status, sync)
  expect(view.glowState).toBe(EXPECTED_GLOW_STATES[value])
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

it.each([
  ['idle', true], ['hosting', false], ['lan', false], ['remote', false], ['sync-upload', false], ['lookup', false]
] as const)('allows dev mode only when the real %s state is safe to replace on screen', (state, allowed) => {
  const { status, sync } = previewSnapshot(state, 'Ana', '2026-12-16T12:00:00Z', 0.5)
  expect(canPreviewSession(status, sync)).toBe(allowed)
})
