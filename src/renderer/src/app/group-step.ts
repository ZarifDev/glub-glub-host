export type GroupStep = 'code' | 'create'

export interface OpenedStep {
  groupKey?: string
  step?: GroupStep
}

/** A step closes with the group it was opened in, except creating: the new group is saved before its network is ready. */
export const stepIn = (opened: OpenedStep, groupKey: string | undefined): GroupStep | undefined =>
  opened.step === 'create' || opened.groupKey === groupKey ? opened.step : undefined
