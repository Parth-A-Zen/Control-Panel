import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CURRENCIES, addEntry, addMonths, amountText, byMonth, changeCurrency, changeEntry, currencyOf, deleteEntry, entriesIn, isFinance, lastNamed, parseAmount, sixMonths, spending, startIn, type Entry, type Finance } from './rules.ts'
import { BLANK, initialState, parseState, stateText } from '../../core/state.ts'
import { whose } from '../../storage/folder.ts'

const entry = (id: string, amount: number, day = '2026-12-29', more: Partial<Entry> = {}): Entry => ({ id, name: id, amount, in: false, category: 'food', day, ...more })
const euros = (...entries: Entry[]): Finance => ({ ...startIn('EUR'), entries })

test('typed amounts become whole numbers of the smallest unit', () => {
  for (const [typed, digits, point, amount] of [
    ['12.50', 2, '.', 1250], ['12,50', 2, '.', 1250], ['12,5', 2, ',', 1250], ['12', 2, '.', 1200], [' 12. ', 2, '.', 1200], ['.5', 2, '.', 50], ['0,01', 2, '.', 1], ['0.29', 2, '.', 29], ['1.15', 2, '.', 115],
    ['1,234.50', 2, '.', 123450], ['1.234,50', 2, '.', 123450], ['1 234,50', 2, ',', 123450], ['1’234.50', 2, '.', 123450], ['1,00,000', 2, '.', 10000000], ['1,00,000.75', 2, '.', 10000075], ['1.234.567', 2, '.', 123456700],
    ['1,234', 2, '.', 123400], ['1.234', 2, ',', 123400], ['1,234', 0, '.', 1234], ['500', 0, '.', 500], ['1.234', 3, '.', 1234], ['0,500', 3, '.', 500], ['99999999999', 2, '.', 9999999999900],
  ] as const) assert.equal(parseAmount(typed, digits, point), amount, `${typed} with ${digits}`)
})

test('what is not an amount is refused, and so is what could mean two things', () => {
  for (const typed of ['', ' ', '.', ',', 'abc', '12a', '-5', '+5', '0', '0,00', '1.2.3', '12,34,56', '1,23,4', '12.345', '1.234', '1,2.3', '1.234,567', '1.,5', '1e3', '€5', 'NaN', 'Infinity', '1 2', '12,345,67', '100000000000', '٣']) assert.equal(parseAmount(typed, 2), null, typed)
  for (const typed of ['12.5', '1.00', '0,1']) assert.equal(parseAmount(typed, 0), null, typed)
})

test('an amount to edit reads back the same', () => {
  for (const digits of [0, 2, 3]) for (const point of ['.', ',']) for (const amount of [1, 50, 1234, 100000, 99999999999]) assert.equal(parseAmount(amountText(amount, digits, point), digits, point), amount)
  assert.equal(amountText(5, 2), '0.05')
  assert.equal(amountText(1234, 0), '1234')
})

test('the currency is guessed from the language', () => {
  for (const [language, currency] of [['en-US', 'USD'], ['en-GB', 'GBP'], ['de', 'EUR'], ['en-IN', 'INR'], ['hi', 'INR'], ['ja', 'JPY'], ['de-CH', 'CHF'], ['en-AQ', 'USD'], ['en', 'USD']]) assert.equal(currencyOf(language), currency)
  for (const c of CURRENCIES) assert.ok(isFinance(startIn(c)), c)
})

test('another currency changes only the sign', () => {
  const f = euros(entry('a', 1250), entry('b', 300))
  assert.deepEqual(changeCurrency(f, 'USD'), { ...f, currency: 'USD' })
  assert.deepEqual(changeCurrency(f, 'KWD'), { currency: 'KWD', digits: 3, entries: [entry('a', 12500), entry('b', 3000)] })
  assert.deepEqual(changeCurrency(f, 'JPY'), { ...f, currency: 'JPY' }) // 12.50 has no place in whole yen, so the decimals stay
  assert.deepEqual(changeCurrency(euros(entry('a', 1200)), 'JPY'), { currency: 'JPY', digits: 0, entries: [entry('a', 12)] })
  for (const through of ['JPY', 'KWD', 'USD']) for (const all of [f, euros(entry('a', 1200)), euros()]) assert.deepEqual(changeCurrency(changeCurrency(all, through), 'EUR'), all)
})

test('entries are added, changed and deleted', () => {
  const f = addEntry(euros(entry('a', 1)), entry('b', 2))
  assert.deepEqual(changeEntry(f, entry('a', 5)).entries, [entry('a', 5), entry('b', 2)])
  assert.deepEqual(deleteEntry(f, 'a').entries, [entry('b', 2)])
})

test('the last entry with the same name is found', () => {
  const all = [entry('1', 1, '2026-12-29', { name: 'Coffee' }), entry('2', 1, '2026-12-01', { name: 'coffee' }), entry('3', 1, '2026-12-29', { name: 'Tea' })]
  assert.equal(lastNamed(all, ' COFFEE ')?.id, '2')
  assert.equal(lastNamed(all, 'cof'), undefined)
  assert.equal(lastNamed([entry('', 1)], ' '), undefined)
})

test('months are added up, and their entries go from new to old', () => {
  const all = [entry('a', 1, '2026-12-02'), entry('b', 2, '2026-12-28'), entry('c', 4, '2026-12-28'), entry('d', 8, '2026-11-30', { in: true }), entry('e', 16, '2026-11-30', { category: 'fun' }), entry('f', 3, '2026-12-01', { category: 'fun' })]
  assert.deepEqual([...byMonth(all)], [['2026-12', { in: 0, out: 10 }], ['2026-11', { in: 8, out: 16 }]])
  assert.deepEqual(entriesIn(all, '2026-12').map((e) => e.id), ['c', 'b', 'a', 'f'])
  assert.deepEqual(spending(entriesIn(all, '2026-12')), [['food', 7], ['fun', 3]])
  assert.deepEqual(spending([entry('d', 8, '2026-11-30', { in: true })]), [])
})

test('six months hold the one in view, and end now if they can', () => {
  assert.equal(addMonths('2026-12', 1), '2027-01')
  assert.equal(addMonths('2027-01', -13), '2025-12')
  const ends = (month: string) => [sixMonths(month, '2026-12').at(0), sixMonths(month, '2026-12').at(-1)]
  assert.deepEqual(ends('2026-12'), ['2026-07', '2026-12'])
  assert.deepEqual(ends('2026-07'), ['2026-07', '2026-12'])
  assert.deepEqual(ends('2026-03'), ['2026-03', '2026-08'])
  assert.deepEqual(ends('2027-02'), ['2026-09', '2027-02'])
})

test('data without money in it stays exactly as it was, so nobody is asked which data to use', () => {
  assert.ok(!BLANK.includes('finance'))
  assert.equal(stateText(parseState(BLANK)), BLANK)
  const old = JSON.stringify({ ...initialState, note: 'Keep me', habits: [{ id: 'h', name: 'h', plans: [{ from: '2026-12-01', days: [1] }], done: [] }] })
  const read = parseState(old)
  assert.deepEqual(read, JSON.parse(old))
  assert.ok(!('finance' in read))
  assert.equal(whose(null, stateText(parseState(old)), stateText(JSON.parse(old)), BLANK), 'same')
  assert.equal(whose(null, stateText(parseState(BLANK)), stateText(read), BLANK), 'theirs')
})

test('money is saved and read back; damaged money is set aside', () => {
  const f = euros(entry('a', 1250), entry('b', 1, '2024-02-29', { in: true, category: 'pay' }))
  const text = stateText({ ...initialState, finance: f })
  assert.deepEqual(parseState(text).finance, f)
  assert.equal(stateText(parseState(text)), text)
  const e = f.entries[0]
  for (const bad of [
    null, [], {}, { ...f, currency: 'euro' }, { ...f, currency: undefined }, { ...f, digits: 1.5 }, { ...f, digits: -1 }, { ...f, digits: 9 }, { ...f, entries: null },
    ...[null, {}, { ...e, id: 1 }, { ...e, name: null }, { ...e, amount: 1.5 }, { ...e, amount: 0 }, { ...e, amount: -1 }, { ...e, amount: '5' }, { ...e, amount: 1e300 }, { ...e, in: 1 }, { ...e, category: 'gold' }, { ...e, category: 'toString' }, { ...e, day: '2026-02-30' }, { ...e, day: '' }].map((b) => ({ ...f, entries: [b] })),
  ]) {
    const read = parseState(JSON.stringify({ ...initialState, finance: bad }))
    assert.ok(!('finance' in read), JSON.stringify(bad))
    assert.deepEqual(read.damaged, [JSON.parse(JSON.stringify({ finance: bad }))])
  }
})
