/** Adds a record's current choice when it isn't among the loaded options, for
 *  example on something shared by another user, so the dropdown can name it. */
export function withCurrent<T extends { id: number }>(options: T[], current: T | null | undefined | false | 0 | ""): T[] {
  return !current || options.some((o) => o.id === current.id) ? options : [...options, current];
}
