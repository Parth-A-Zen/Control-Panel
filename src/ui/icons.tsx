/** One that is not `shown` keeps its place, so that it can fade in and out. */
export const Icon = ({ path, shown }: { path: string; shown?: boolean }) => <svg className="icon" data-shown={shown} viewBox="0 0 24 24" aria-hidden="true"><path d={path} /></svg>

/** The pictures that several features use. */
export const PLUS = 'M12 5v14M5 12h14'
export const DOWN = 'M7 10l5 5 5-5'
export const MORE = 'M5 12h.01M12 12h.01M19 12h.01'
export const FOLDER = 'M4 5.500h5.500l2.500 3h8v10.500H4z'
export const SEARCH = 'M10.500 4a6.500 6.500 0 100 13 6.500 6.500 0 000-13zM15.500 15.500L20 20'
export const CLOSE = 'M6 6l12 12M18 6L6 18'
