/** Plain text notes, in one list that can be saved as JSON. */
export type Note = {
  /** Also what follows the # in the address, so only letters, digits, - and _. */
  id: string
  text: string
  /** When it was last written in, in milliseconds. */
  changed: number
  pinned: boolean
}

export const isBlank = (note: Note) => !/\S/.test(note.text)
const wordsOf = (query: string) => query.toLowerCase().split(/\s+/).filter(Boolean)

/** Those with all the words somewhere in them. The pinned ones first, and then the last changed. */
export function findNotes(notes: Note[], query = ''): Note[] {
  const words = wordsOf(query)
  const found = words.length ? notes.filter((n) => {
    const text = n.text.toLowerCase()
    return words.every((w) => text.includes(w))
  }) : [...notes]
  return found.sort((a, b) => +b.pinned - +a.pinned || b.changed - a.changed)
}

/** The first line, and a short piece of the rest: how it goes on, or where what is looked for is. `at` is where the piece starts. */
export function brief(text: string, query = ''): { title: string; piece: string; at: number } {
  const start = Math.max(text.search(/\S/), 0)
  const title = text.slice(start, start + 200).split('\n', 1)[0].trimEnd()
  const rest = start + title.length
  let at = rest
  if (query.trim()) {
    const low = text.toLowerCase()
    // As it was typed, or else the longest word, which says the most.
    const found = [query.trim().toLowerCase(), ...wordsOf(query).sort((a, b) => b.length - a.length)].map((w) => low.indexOf(w, rest)).find((i) => i >= 0) ?? 0
    // Near the start it can be seen anyway. Otherwise from a word or two before it.
    if (found > rest + 40) at = Math.max(rest, text.slice(0, found - 12).search(/\S*$/), found - 40)
  }
  return { title, piece: (at > rest ? '…' : '') + text.slice(at, at + 300).trim().replace(/\s+/g, ' ').slice(0, 120), at }
}

const lines = new WeakMap<Note, string>()
/** What is saved: one line for each note, without the empty ones. What has not changed since the last time is not worked out again. */
export function notesText(notes: Note[]): string {
  const all = notes.filter((n) => !isBlank(n)).map((n) => {
    if (!lines.has(n)) lines.set(n, JSON.stringify(n))
    return lines.get(n)!
  })
  return `{"notes": [\n${all.join(',\n')}\n]}\n`
}

/** Reads what was saved. Throws if anything in it is not a note. */
export function parseNotes(text: string): Note[] {
  const notes: Note[] | undefined = JSON.parse(text)?.notes
  const isNote = (n: Note | null) =>
    !!n && typeof n === 'object' &&
    typeof n.id === 'string' && /^[\w-]+$/.test(n.id) &&
    typeof n.text === 'string' && typeof n.pinned === 'boolean' &&
    typeof n.changed === 'number' && Math.abs(n.changed) <= 8.64e15 // or it is not a date
  if (!Array.isArray(notes) || !notes.every(isNote) || new Set(notes.map((n) => n.id)).size !== notes.length) throw new Error('The notes are damaged')
  return notes.map((n) => ({ ...n, text: n.text.replace(/\r\n?/g, '\n') })) // as a text field has them
}
