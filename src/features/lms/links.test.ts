import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lecturesFrom, openable, playerOf, siteOf } from './links.ts'

const ID = 'abcDEF_-123'
const at = (rest: string) => `https://www.youtube-nocookie.com/embed/${rest}`

test('only web addresses can be opened', () => {
  const open = (url: string) => openable({ name: '', url })
  assert.equal(open('youtube.com/watch?v=1'), 'https://youtube.com/watch?v=1')
  assert.equal(open('http://a.b/c'), 'http://a.b/c')
  for (const bad of ['', 'javascript:alert(1)', 'JavaScript://a.b/%0aalert(1)', 'data:text/html,<b>', 'file:///c:/x', 'word']) assert.ok(!/^(?!https?:)/.test(open(bad) ?? 'https:'), bad)
  assert.equal(open('javascript:alert(1)'), null)
})

test('every kind of link to a video plays, from its start time', () => {
  for (const url of [`https://www.youtube.com/watch?v=${ID}`, `https://m.youtube.com/watch?app=x&v=${ID}&list=PL1`, `https://youtu.be/${ID}?si=x`, `https://youtube.com/shorts/${ID}`, `https://www.youtube.com/live/${ID}`, `https://www.youtube.com/embed/${ID}`, `https://www.youtube-nocookie.com/embed/${ID}`])
    assert.equal(playerOf(url), at(`${ID}?autoplay=1`), url)
  for (const [time, start] of [['t=90', 90], ['t=90s', 90], ['t=1h2m3s', 3723], ['start=5', 5], ['t=2m', 120]] as const) assert.equal(playerOf(`https://youtu.be/${ID}?${time}`), at(`${ID}?autoplay=1&start=${start}`))
  assert.equal(playerOf(`https://youtu.be/${ID}?t=soon`), at(`${ID}?autoplay=1`))
  assert.equal(playerOf('https://www.youtube.com/playlist?list=PLab_1-2'), at('videoseries?list=PLab_1-2&autoplay=1'))
  assert.equal(playerOf('https://www.youtube.com/embed/videoseries?list=PLab'), at('videoseries?list=PLab&autoplay=1'))
})

test('nothing else gets a player', () => {
  for (const url of ['https://www.youtube.com/@someone', 'https://www.youtube.com/', 'https://youtu.be/', 'https://youtube.com/watch?v=short', 'https://youtube.com/watch?v=%22onload%3D', `https://notyoutube.com/watch?v=${ID}`, `https://youtube.com.evil.example/watch?v=${ID}`, 'https://ocw.mit.edu/courses/x/'])
    assert.equal(playerOf(url), null, url)
  assert.equal(siteOf('https://ocw.mit.edu/courses/x/'), 'MIT OpenCourseWare')
  assert.equal(siteOf('https://www.example.com/a'), 'example.com')
})

test('one line makes one lecture, and a range makes them all', () => {
  assert.deepEqual(lecturesFrom('  Vectors ', 0), [{ title: 'Vectors' }])
  assert.deepEqual(lecturesFrom('\n \r\n', 0), [])
  const range = lecturesFrom('Lecture 1 to 24', 0)
  assert.equal(range.length, 24)
  assert.deepEqual([range[0], range[23]], [{ title: 'Lecture 1' }, { title: 'Lecture 24' }])
  assert.equal(lecturesFrom('Part 08 to 12', 0)[0].title, 'Part 08')
  for (const one of ['From 9 to 5', 'Lecture 1 to 9999', '1939-1945', 'Lecture 3 to 3']) assert.deepEqual(lecturesFrom(one, 0), [{ title: one }])
  assert.equal(lecturesFrom('A 1 to 3\nB', 0).length, 2)
})

test('links in a line become its links', () => {
  const [a, b, c, d, e] = lecturesFrom(`1. Vectors - https://youtu.be/${ID}?t=5\r\n• Matrices (ocw.mit.edu/x/)\n\nyoutube.com/watch?v=1\nand/or, v1.2/3\nBoth: https://a.b/x_(y) | https://c.d/`, 4)
  assert.deepEqual(a, { title: '1. Vectors', links: [{ name: '', url: `https://youtu.be/${ID}?t=5` }] })
  assert.deepEqual(b, { title: 'Matrices', links: [{ name: '', url: 'https://ocw.mit.edu/x/' }] })
  assert.equal(c.title, 'Lecture 7')
  assert.deepEqual(d, { title: 'and/or, v1.2/3' })
  assert.deepEqual([e.title, e.links!.map((l) => l.url)], ['Both', ['https://a.b/x_(y)', 'https://c.d/']])
})
