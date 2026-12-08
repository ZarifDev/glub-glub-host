interface SegmentedControlProps<Option extends string> {
  options: { value: Option; label: string }[]
  selected: Option
  onChange: (value: Option) => void
}

export function SegmentedControl<Option extends string>({ options, selected, onChange }: SegmentedControlProps<Option>) {
  return (
    <div className="segmented" role="tablist">
      {options.map((option) => (
        <button
          key={option.value}
          role="tab"
          aria-selected={option.value === selected}
          className={option.value === selected ? 'segment segment-selected' : 'segment'}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
