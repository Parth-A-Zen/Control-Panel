/** The part of the saved data that a feature owns. */
export type Piece<D> = {
  /** What it is before anything was done. */
  first: D
  /** Fills in what is missing and repairs what can be. Throws on real damage. Gives the same for the same data, and for what it gave. */
  read: (saved: Partial<D>) => D
  /** A few words for when a choice has to be made between two versions, such as "3 tasks". '' says nothing. */
  about?: (data: D) => string
  /**
   * For every piece added after 2026: all its keys. They are absent until used, so `first` is {}, or data without them would no longer be the same.
   * If it is damaged, only this piece is set aside. Damage in a piece without this refuses all the data.
   */
  later?: Record<keyof D, true>
}

/** What is known of a feature without drawing it. */
export type Feature<D = {}> = { id: string; data?: Piece<D> }
