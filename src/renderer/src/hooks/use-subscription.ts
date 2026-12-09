import { useEffect, useState } from 'react'

export function useSubscription<Value>(
  subscribe: (listener: (value: Value) => void) => () => void,
  initialValue: Value
): Value {
  const [value, setValue] = useState(initialValue)
  useEffect(() => subscribe(setValue), [subscribe])
  return value
}
