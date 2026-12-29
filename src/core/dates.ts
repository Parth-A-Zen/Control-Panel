/** Days are local dates, written YYYY-MM-DD. */
export function dayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function dateOf(day: string): Date {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(day: string, count: number): string {
  const date = dateOf(day)
  date.setDate(date.getDate() + count)
  return dayKey(date)
}

/** Six Monday-first weeks covering the month that contains `day`. */
export function monthGrid(day: string): string[] {
  const first = `${day.slice(0, 8)}01`
  const start = addDays(first, -((dateOf(first).getDay() + 6) % 7))
  return Array.from({ length: 42 }, (_, i) => addDays(start, i))
}

export const dayNumber = (day: string) => Date.parse(day) / 86400000
