import { expect, it, vi } from 'vitest'
import { createTray } from './tray'

const menu = vi.hoisted(() => ({ open: () => {}, labels: [] as string[] }))
vi.mock('./main-window', () => ({ APP_TITLE: 'Test' }))
vi.mock('electron', () => ({
  app: { getFileIcon: async () => null },
  Menu: { buildFromTemplate: (items: { label: string }[]) => items.map(({ label }) => label) },
  Tray: class {
    setToolTip() {}
    on(event: string, handler: () => void) {
      if (event === 'right-click') menu.open = handler
    }
    popUpContextMenu(labels: string[]) {
      menu.labels = labels
    }
  }
}))

it('only offers to stop a local host and updates the same tray on every click', async () => {
  let hosting = false
  const quit = vi.fn()
  await createTray({ isHosting: () => hosting, onOpen: vi.fn(), onStopAndQuit: quit })
  for (const local of [false, true, false]) {
    hosting = local
    menu.open()
    expect(menu.labels).toEqual(['Abrir', local ? 'Parar e sair' : 'Sair'])
  }
  expect(quit).not.toHaveBeenCalled()
})
