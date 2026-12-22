import { createContext, use, ViewTransition, type ReactNode } from 'react'
import './screen-frame.css'

/** Names the area a screen fills. In the same area one screen fades into the next; between areas, each fades where it is. */
export const ScreenArea = createContext('window-screen')

/** Every screen is drawn inside one. The fade only runs for state changed inside `startTransition`. */
export function ScreenFrame({ children }: { children: ReactNode }) {
  return (
    <ViewTransition name={use(ScreenArea)} update="none">
      <div className="screen-frame">{children}</div>
    </ViewTransition>
  )
}
