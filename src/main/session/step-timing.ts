/** Leaves the time of a slow step in the app log, so what delays opening the server shows up in numbers. */
export async function timed<Result>(label: string, step: () => Promise<Result>): Promise<Result> {
  const startedAt = performance.now()
  try {
    return await step()
  } finally {
    console.info(`Abrir servidor: ${label} levou ${Math.round(performance.now() - startedAt)} ms`)
  }
}
