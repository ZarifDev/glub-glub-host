export const rangeOptions = (min: number, max: number, labelOf: (value: number) => string = String) =>
  Array.from({ length: max - min + 1 }, (_, index) => ({ value: String(min + index), label: labelOf(min + index) }))
