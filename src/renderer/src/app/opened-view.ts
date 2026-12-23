import type { MainView } from '../screens/main/MainScreen'

export interface OpenedView {
  /** The server it was opened in; none before the first one. */
  groupKey?: string
  view: MainView
  memberLogin?: string
}

/** A view opened in a server still on its way waits there, and the one on screen stays until the switch. */
export const openView = (openedViews: OpenedView[], shownGroupKey: string | undefined, next: OpenedView): OpenedView[] => [
  ...openedViews.filter(({ groupKey }) => groupKey === shownGroupKey && groupKey !== next.groupKey),
  next
]
