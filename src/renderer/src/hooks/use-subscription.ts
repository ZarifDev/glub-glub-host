import { useEffect, useState } from 'react'

export function useSubscription<Value>(subscribe: (listener: (value: Value) => void) => () => void, initial: Value): Value {
  const [value, setValue] = useState(initial)
  useEffect(() => subscribe(setValue), [subscribe])
  return value
}
