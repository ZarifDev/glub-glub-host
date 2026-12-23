/** A cancelled animation counts as settled, so whoever waits is never left hanging. */
export const settleAnimations = async (element: Element): Promise<void> => {
  await Promise.allSettled(element.getAnimations().map((animation) => animation.finished))
}
