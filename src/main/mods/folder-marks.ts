/**
 * What a game records about having set itself up belongs to its own folder: copied to another, a pack that
 * ties it to the folder asks again every time, and one that does not skips a setup never made there.
 */
const TEXT_SETTINGS = /\.(toml|json5?|properties|txt|cfg|ya?ml|snbt)$/i
const SETTING_LINE = /^\s*"?([\w.-]+)"?\s*[=:]\s*(.*?)(,?)\s*$/
const FOLDER_MARK =
  /(setup|tutorial|welcome|intro|onboarding|first_?(run|launch|start)).*(done|seen|shown|complete|finished|for|version)|^(first_?(run|launch|start)|onboardAccessibility|joinedFirstServer)/i

// Read byte for byte: a file in another encoding goes back exactly as it came.
const BYTES_AS_TEXT = 'latin1'

const markOf = (line: string): string | undefined => {
  const key = SETTING_LINE.exec(line)?.[1]
  return key && FOLDER_MARK.test(key) ? key : undefined
}

/** `incoming` with the marks `own` already holds, so that everything else still follows the player. */
export function keepFolderMarks(incoming: string, own: string): string {
  // By key, in order: sections of one file may repeat a name.
  const kept = new Map<string, string[]>()
  for (const line of own.split('\n')) {
    const key = markOf(line)
    if (key) kept.set(key, [...(kept.get(key) ?? []), line])
  }
  const lines = incoming.split('\n').map((line) => {
    const mine = kept.get(markOf(line) ?? '')?.shift()
    if (mine === undefined) return line
    // A list's last entry takes no comma, whichever position it had where it came from.
    const comma = SETTING_LINE.exec(line)![3]
    return mine.replace(/,?(\s*)$/, `${comma}$1`)
  })
  // A mark with no line to go back to: the file stays as it is rather than lose it.
  return [...kept.values()].some((left) => left.length > 0) ? own : lines.join('\n')
}

/** The bytes to write instead of `incoming`, or undefined when it can be copied as it is. */
export function adaptToFolder(file: string, incoming: Buffer, own: Buffer): Buffer | undefined {
  if (!TEXT_SETTINGS.test(file)) return undefined
  const text = incoming.toString(BYTES_AS_TEXT)
  const kept = keepFolderMarks(text, own.toString(BYTES_AS_TEXT))
  return kept === text ? undefined : Buffer.from(kept, BYTES_AS_TEXT)
}
