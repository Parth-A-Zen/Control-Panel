import { readMade, readOwn, writeMade } from '../../storage/ownFiles.ts'
import { storage } from '../../storage/sync.ts'
import { typeOf } from './rules.ts'

/** As the kind its name says, and never as what the file itself claims. */
export const asPicture = (file: Blob, name: string) => file.slice(0, file.size, typeOf(name))

async function loadImage(blob: Blob) {
  const url = URL.createObjectURL(blob)
  const image = new Image()
  try {
    await new Promise((ok, fail) => {
      image.onload = ok
      image.onerror = fail
      image.src = url
    })
    return image
  } finally {
    URL.revokeObjectURL(url)
  }
}
/** Enough of a picture to know its size. Reading all of a large one takes as much memory as the file. */
const HEAD = 1e6
/** Throws if it cannot be shown. */
export async function sizeOf(file: Blob, name: string) {
  const start = file.size > HEAD && (await loadImage(asPicture(file.slice(0, HEAD), name)).catch(() => null))
  const { naturalWidth: w, naturalHeight: h } = start && start.naturalWidth ? start : await loadImage(asPicture(file, name))
  return { w: w || 1, h: h || 1 }
}

/** The longer side of a picture on the wall. A larger one is made smaller, as each takes memory by its size. */
const LONG = 1280
async function makeSmaller(file: Blob, name: string) {
  const { w, h } = await sizeOf(file, name)
  if (Math.max(w, h) <= LONG || typeOf(name) === 'image/svg+xml') return asPicture(file, name)
  const [wide, high] = [w, h].map((side) => Math.max(1, Math.round((side * LONG) / Math.max(w, h))))
  const small = await createImageBitmap(asPicture(file, name), { resizeWidth: wide, resizeHeight: high, resizeQuality: 'high' }) // away from the page, which would stand still
  const canvas = new OffscreenCanvas(wide, high)
  canvas.getContext('2d', { willReadFrequently: true })!.drawImage(small, 0, 0) // or it goes to the graphics card, and stays there for a while
  small.close()
  return canvas.convertToBlob({ type: 'image/webp', quality: 0.8 })
}

type Made = { picture: Blob; size: number; changed: number }
/** One at a time, as a photo takes some 100 MB until it is smaller. */
let making: Promise<unknown> = Promise.resolve()
/** The picture as the wall shows it, and which version it is. Null when there is none. `wanted` is asked again once it is its turn. */
export async function pictureOf(name: string, wanted: () => boolean): Promise<{ picture: Blob; version: string } | null> {
  const before = () => readMade<Made>(name).catch(() => undefined)
  const [found, made] = [await readOwn(name), await before()]
  // While the folder is out of reach, the last picture made of it is as good.
  if (!found) return made && storage().name && storage().at !== 'on' ? { picture: made.picture, version: `${made.size} ${made.changed}` } : null
  const { file, changed } = found
  const version = `${file.size} ${changed}`
  // One made before the file went to the folder is of the same file.
  const fits = (made?: Made) => made?.size === file.size && (made.changed === changed || !made.changed)
  if (made && fits(made)) return { picture: made.picture, version }
  const turn = making.then(async () => {
    if (!wanted()) return null
    const since = await before() // it may have been asked for twice
    if (since && fits(since)) return { picture: since.picture, version }
    const picture = await makeSmaller(file, name)
    await writeMade(name, { picture, size: file.size, changed } satisfies Made).catch(() => {}) // without room for it, it is made again next time
    return { picture, version }
  })
  making = turn.catch(() => {})
  return turn
}
