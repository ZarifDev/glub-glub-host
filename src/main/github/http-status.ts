export const HttpStatus = {
  notModified: 304,
  badRequest: 400,
  unauthorized: 401,
  forbidden: 403,
  notFound: 404,
  conflict: 409,
  unprocessable: 422,
  tooManyRequests: 429,
  firstServerError: 500
} as const

export const isServerError = (status: number): boolean => status >= HttpStatus.firstServerError
