/** For names written by another member's app: Windows also splits a path at a backslash. */
export const isSafeRelativePath = (path: string): boolean => !/[\\:\x00-\x1f]/.test(path) && path.split('/').every((part) => part !== '' && !/^[. ]+$/.test(part))
