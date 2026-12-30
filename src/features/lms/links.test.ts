import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lecturesFrom, lecturesOfList, momentText, momentsIn, noteMoment, openable, placeIn, playerOf, playlistOf, siteOf, tellingOf, tellsOf } from './links.ts'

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

test('a player tells this page how far it is, and starts where it is asked to', () => {
  const page = '&enablejsapi=1&origin=http%3A%2F%2Flocalhost%3A5173'
  assert.equal(tellingOf(at(`${ID}?autoplay=1&start=90`), 'http://localhost:5173'), at(`${ID}?autoplay=1&start=90${page}`))
  assert.equal(tellingOf(at(`${ID}?autoplay=1&start=90`), 'http://localhost:5173', { at: 754 }), at(`${ID}?autoplay=1&start=754${page}`))
})

test('a video goes on where it was stopped, and near its end from the start', () => {
  const url = `https://youtu.be/${ID}`
  assert.deepEqual(placeIn(url, { currentTime: 754.8, duration: 1200, playlist: null, playlistIndex: -1, videoData: { video_id: ID } }), { url, at: 754 })
  assert.deepEqual(placeIn(url, { currentTime: 754, duration: 0 }), { url, at: 754 }, 'one that is live has no end')
  for (const none of [{}, { currentTime: 3, duration: 1200 }, { currentTime: 1185, duration: 1200 }, { currentTime: 700, duration: 1200, playerState: 0 }]) assert.equal(placeIn(url, none), undefined)
  const list = { duration: 1200, playlist: ['a', ID], videoData: { video_id: ID } }
  assert.deepEqual(placeIn(url, { ...list, currentTime: 2, playlistIndex: 1 }), { url, at: 2, video: ID }, 'the second one has begun')
  assert.equal(placeIn(url, { ...list, currentTime: 1190, playlistIndex: 1 }), undefined)
  assert.ok(placeIn(url, { ...list, currentTime: 1190, playlistIndex: 0 }), 'the next one follows')
  const player = at('videoseries?list=PL1&autoplay=1')
  assert.equal(tellingOf(player, 'http://a.b', { at: 9, video: ID }), at(`${ID}?list=PL1&autoplay=1&start=9&enablejsapi=1&origin=http%3A%2F%2Fa.b`))
  assert.match(tellingOf(player, 'http://a.b', { at: 9, video: '../x' }), /videoseries/)
  for (const other of ['', 'x', 'null', '5', '{"event":"onReady"}', undefined, { a: 1 }]) assert.equal(tellsOf(other), undefined)
  assert.equal(tellsOf('{"info":{"currentTime":5}}')!.currentTime, 5)
})

test('a playlist becomes a lecture for each video', () => {
  assert.deepEqual(['https://youtube.com/playlist?list=PL_1-a', `https://www.youtube.com/watch?v=${ID}&list=PL2`, `https://youtu.be/${ID}?list=PL3`].map(playlistOf), ['PL_1-a', 'PL2', 'PL3'])
  assert.deepEqual([`https://youtu.be/${ID}`, 'https://a.b/playlist?list=PL1', 'https://youtube.com/playlist?list=a/b'].map(playlistOf), [null, null, null])
  assert.deepEqual(lecturesOfList([ID, '../x', 'aaaaaaaaaaa'], new Map([[ID, ' Vectors ']]), 4), [
    { title: 'Vectors', links: [{ name: '', url: `https://www.youtube.com/watch?v=${ID}` }] },
    { title: 'Lecture 6', links: [{ name: '', url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa' }] },
  ])
})

test('the moments in a note are found, and nothing of it is lost', () => {
  assert.deepEqual([5, 754.9, 3723].map(momentText), ['0:05', '12:34', '1:02:03'])
  const text = 'Start 0:05, then (12:34) and\n1:02:03: the end, 100:00'
  assert.deepEqual(momentsIn(text).flatMap((p) => p.at ?? []), [5, 754, 3723, 6000])
  assert.equal(momentsIn(text).map((p) => p.text).join(''), text)
  for (const none of ['', '1:75', '12:345', '1:2:3:44', 'a:bc', '1:02:03:04']) assert.ok(momentsIn(none).every((p) => p.at === undefined), none)
})

test('a moment goes where the cursor is', () => {
  assert.deepEqual(noteMoment('', 0, 754), { note: '12:34 ', cursor: 6 })
  assert.deepEqual(noteMoment('Forces', 6, 5), { note: 'Forces\n0:05 ', cursor: 12 })
  assert.deepEqual(noteMoment('Forces\n', 7, 5), { note: 'Forces\n0:05 ', cursor: 12 })
  assert.deepEqual(noteMoment('see and more', 3, 5), { note: 'see 0:05 and more', cursor: 8 })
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
