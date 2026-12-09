export const lastPathSegment = (path: string): string => path.split(/[\\/]/).filter(Boolean).pop() ?? path
