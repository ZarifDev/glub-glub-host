import { ViewTransition, type ReactNode } from 'react'
import { ScreenArea } from '../../components/screen-frame/ScreenFrame'
import './main-screen.css'

export type MainView = 'home' | 'mods' | 'world' | 'members' | 'settings'

const GROUP_TABS = [
  { view: 'home', label: 'Servidor' },
  { view: 'world', label: 'Mundo' },
  { view: 'mods', label: 'Mods' },
  { view: 'members', label: 'Membros' }
] as const

interface GroupTabsProps {
  view: MainView
  onViewChange: (view: MainView) => void
  /** Takes the place of a screen just like it, so nothing on it fades in again. */
  isContinuing?: boolean
  children: ReactNode
}

/** The page of a server: its tabs and the screen of the one that is open. */
export function GroupTabs({ view: openView, onViewChange, isContinuing, children }: GroupTabsProps) {
  return (
    <div className="main-screen" data-home={openView === 'home' || undefined} data-continuing={isContinuing || undefined}>
      <ViewTransition update="none">
        <nav className="group-navigation" aria-label="Seções do servidor">
          {GROUP_TABS.map(({ view, label }) => (
            <button key={view} type="button" aria-current={view === openView ? 'page' : undefined} onClick={() => onViewChange(view)}>
              {label}
            </button>
          ))}
        </nav>
      </ViewTransition>
      <div className="main-screen-content">
        <ScreenArea value="group-screen">{children}</ScreenArea>
      </div>
    </div>
  )
}
