const FIRST_NAME_SUFFIX = 2

const nameCandidate = (name: string, attempt: number): string => (attempt < FIRST_NAME_SUFFIX ? name : `${name}-${attempt}`)

/** The first of name, name-2, name-3 and so on, that is still free. */
export async function pickFreeName(name: string, isTaken: (candidate: string) => Promise<boolean>): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    const candidate = nameCandidate(name, attempt)
    if (!(await isTaken(candidate))) return candidate
  }
}
