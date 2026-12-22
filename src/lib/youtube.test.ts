import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { fetchYouTubeVideos, parseYouTubeFeed } from './youtube'

// One entry in the shape YouTube's channel feed returns.
const oneVideoFeed = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
 <title>Michael DeMarco</title>
 <entry>
  <id>yt:video:34286WKuvbk</id>
  <yt:videoId>34286WKuvbk</yt:videoId>
  <title>Graduation Speech &amp; Q&amp;A</title>
  <link rel="alternate" href="https://www.youtube.com/watch?v=34286WKuvbk"/>
  <published>2025-07-04T02:02:15+00:00</published>
  <updated>2026-11-30T22:12:51+00:00</updated>
  <media:group>
   <media:title>Graduation Speech &amp; Q&amp;A</media:title>
   <media:thumbnail url="https://i4.ytimg.com/vi/34286WKuvbk/hqdefault.jpg" width="480" height="360"/>
   <media:description>Student Speaker
Tuesday, May 27, 2025</media:description>
  </media:group>
 </entry>
</feed>`

test('a feed entry becomes a video with its watch URL, text, publish date and thumbnail', () => {
  const videos = parseYouTubeFeed(oneVideoFeed)

  assert.deepEqual(videos, [
    {
      id: '34286WKuvbk',
      url: 'https://www.youtube.com/watch?v=34286WKuvbk',
      title: 'Graduation Speech & Q&A',
      description: 'Student Speaker\nTuesday, May 27, 2025',
      publishedDate: '2025-07-04T02:02:15+00:00',
      thumbnail: 'https://i4.ytimg.com/vi/34286WKuvbk/hqdefault.jpg',
    },
  ])
})

test('a numeric video title stays text', () => {
  const feed = oneVideoFeed.replace(
    '<title>Graduation Speech &amp; Q&amp;A</title>',
    '<title>2024</title>'
  )

  assert.equal(parseYouTubeFeed(feed)[0].title, '2024')
})

test('a video without a description gets an empty one', () => {
  const feed = oneVideoFeed.replace(
    /<media:description>[\s\S]*<\/media:description>/,
    '<media:description></media:description>'
  )

  assert.equal(parseYouTubeFeed(feed)[0].description, '')
})

test('a channel with no videos parses to an empty list', () => {
  const feed =
    '<feed xmlns="http://www.w3.org/2005/Atom"><title>Empty</title></feed>'

  assert.deepEqual(parseYouTubeFeed(feed), [])
})

test("YouTube's HTML error page is rejected instead of read as zero videos", () => {
  const errorPage =
    '<!DOCTYPE html><html lang=en><title>Error 503 (Server Error)!!1</title></html>'

  assert.throws(() => parseYouTubeFeed(errorPage), {
    message: 'YouTube response is not an Atom feed',
  })
})

test('an entry without a thumbnail is rejected and named', () => {
  const feed = oneVideoFeed.replace(/<media:thumbnail[^>]*\/>/, '')

  assert.throws(() => parseYouTubeFeed(feed), {
    message:
      /^YouTube feed entry is missing its id, title, publish date or thumbnail: \{"id":"yt:video:34286WKuvbk"/,
  })
})

// Serves every request with the given status and body until closed.
async function serve(status: number, body: string) {
  const server = createServer((_req, res) => {
    res.statusCode = status
    res.end(body)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return { url: `http://127.0.0.1:${port}/feed`, close: () => server.close() }
}

const fastRetry = { maxRetries: 2, backoff: { initial: 1, max: 1, factor: 1 } }

test('fetching reads the videos from the feed URL', async () => {
  const youtube = await serve(200, oneVideoFeed)

  const result = await fetchYouTubeVideos(youtube.url).finally(youtube.close)

  assert.deepEqual(
    result.status === 'ok' && result.videos.map((video) => video.id),
    ['34286WKuvbk']
  )
})

test('fetching retries when YouTube answers 503 and then recovers', async () => {
  let requests = 0
  const server = createServer((_req, res) => {
    requests += 1
    res.statusCode = requests === 1 ? 503 : 200
    res.end(requests === 1 ? '' : oneVideoFeed)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  const warn = mock.method(console, 'warn', () => {})

  const result = await fetchYouTubeVideos(
    `http://127.0.0.1:${port}/feed`,
    fastRetry
  ).finally(() => {
    warn.mock.restore()
    server.close()
  })

  assert.equal(result.status, 'ok')
})

test('YouTube answering 503 on every attempt is reported as unavailable', async () => {
  const youtube = await serve(503, '')
  const warn = mock.method(console, 'warn', () => {})

  const result = await fetchYouTubeVideos(youtube.url, fastRetry).finally(
    () => {
      warn.mock.restore()
      youtube.close()
    }
  )

  assert.deepEqual(result, {
    status: 'unavailable',
    reason: `Failed to fetch ${youtube.url} after 2 attempts`,
  })
})

test('a 429 rate limit on every attempt is reported as unavailable', async () => {
  const youtube = await serve(429, '')
  const warn = mock.method(console, 'warn', () => {})

  const result = await fetchYouTubeVideos(youtube.url, fastRetry).finally(
    () => {
      warn.mock.restore()
      youtube.close()
    }
  )

  assert.equal(result.status, 'unavailable')
})

test('a 404, as a wrong channel ID gives, fails instead of being reported as unavailable', async () => {
  const youtube = await serve(404, '')
  const warn = mock.method(console, 'warn', () => {})

  const fetching = fetchYouTubeVideos(youtube.url, fastRetry).finally(() => {
    warn.mock.restore()
    youtube.close()
  })

  await assert.rejects(fetching, {
    message: `Failed to fetch ${youtube.url} after 2 attempts`,
  })
})

test('an HTML page served with a 200 fails instead of being reported as unavailable', async () => {
  const youtube = await serve(200, '<!DOCTYPE html><title>Sign in</title>')

  const fetching = fetchYouTubeVideos(youtube.url).finally(youtube.close)

  await assert.rejects(fetching, {
    message: 'YouTube response is not an Atom feed',
  })
})
