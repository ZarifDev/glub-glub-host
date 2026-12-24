import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import type { Group, LocalProfile } from '../../../shared/contract'
import { EMPTY_PROFILE, IDLE_JOIN_STATE, NO_UPDATE_STATE } from '../../../shared/initial-states'
import { ScreenRouter } from './ScreenRouter'

vi.mock('./glub-glub-host', () => ({ hostApi: {} }))
vi.mock('../hooks/use-session-status', () => ({ useSessionStatus: () => ({ phase: 'idle' }) }))
vi.mock('../components/server-layout/ServerLayout', () => ({ ServerLayout: ({ children }: { children: ReactNode }) => children }))
vi.mock('../screens/main/MainScreen', () => ({ MainScreen: () => 'Servidor selecionado' }))

function render(profile: LocalProfile) {
  return renderToStaticMarkup(createElement(ScreenRouter, {
    profile: { ...profile, playerName: 'Ana', account: { login: 'ana', avatarUrl: '' } },
    joinState: IDLE_JOIN_STATE,
    update: NO_UPDATE_STATE,
    checks: [{ id: 'minecraft', state: 'missing', recovery: 'choose-minecraft-folder' }],
    joinRequests: [],
    onProfileChanged: vi.fn(),
    onRefreshChecks: vi.fn()
  }))
}

it('keeps the server screen open when the Minecraft folder is missing', () => {
  const group: Group = { owner: 'ana', name: 'mundo', radminNetwork: '', radminPassword: '' }
  expect(render({ ...EMPTY_PROFILE, groups: [group], activeGroup: group })).toBe('Servidor selecionado')
})

it('still offers the Minecraft setup before the first group', () => {
  expect(render(EMPTY_PROFILE)).toContain('Pasta do Minecraft')
})
