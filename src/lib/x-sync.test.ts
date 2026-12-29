import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { syncXPosts } from './x-sync'

const fastRetry = { maxRetries: 2, backoff: { initial: 1, max: 1, factor: 1 } }

// Stands in for both X's API and its image CDN. The handler gets the server's
// own base URL so a response can point photo URLs back at it.
async function serve(
  handler: (
    request: IncomingMessage,
    response: ServerResponse,
    baseUrl: string
  ) => void
) {
  let baseUrl = ''
  const server = createServer((request, response) =>
    handler(request, response, baseUrl)
  )
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  baseUrl = `http://127.0.0.1:${port}`
  return { baseUrl, close: () => server.close() }
}

async function aPublicDir() {
  return fs.mkdtemp(path.join(os.tmpdir(), 'x-sync-test-'))
}

function json(response: ServerResponse, body: unknown) {
  response.setHeader('Content-Type', 'application/json')
  response.end(JSON.stringify(body))
}

test('only tweets newer than the last one read are asked for, with the token in a header', async () => {
  const seen: { authorization?: string; url?: string }[] = []
  const x = await serve((request, response) => {
    seen.push({
      authorization: request.headers.authorization,
      url: request.url,
    })
    json(response, { meta: { result_count: 0 } })
  })

  await syncXPosts({
    token: 'test-token',
    data: { newestId: '2136520054871298415', posts: [] },
    publicDir: await aPublicDir(),
    tweetsUrl: `${x.baseUrl}/tweets`,
  }).finally(x.close)

  assert.deepEqual(seen, [
    {
      authorization: 'Bearer test-token',
      url: '/tweets?since_id=2136520054871298415&max_results=100&exclude=retweets&tweet.fields=created_at%2Cconversation_id%2Cin_reply_to_user_id%2Creferenced_tweets%2Centities%2Cnote_tweet%2Cattachments&expansions=attachments.media_keys&media.fields=type%2Curl',
    },
  ])
})

test('nothing new leaves the data as it was', async () => {
  const x = await serve((_request, response) => {
    json(response, { meta: { result_count: 0 } })
  })

  const data = await syncXPosts({
    token: 'test-token',
    data: { newestId: '100', posts: [] },
    publicDir: await aPublicDir(),
    tweetsUrl: `${x.baseUrl}/tweets`,
  }).finally(x.close)

  assert.deepEqual(data, { newestId: '100', posts: [] })
})

test('a new post is returned and its photo is saved as WebP in the site', async () => {
  const jpeg = await sharp({
    create: { width: 2000, height: 10, channels: 3, background: '#c00' },
  })
    .jpeg()
    .toBuffer()
  const x = await serve((request, response, baseUrl) => {
    if (request.url === '/media/HWd4BTVa8AAdagK.jpg') {
      response.setHeader('Content-Type', 'image/jpeg')
      return response.end(jpeg)
    }
    json(response, {
      data: [
        {
          id: '201',
          text: 'last day',
          created_at: '2026-11-06T19:58:42.000Z',
          attachments: { media_keys: ['3_1'] },
        },
      ],
      includes: {
        media: [
          {
            media_key: '3_1',
            type: 'photo',
            url: `${baseUrl}/media/HWd4BTVa8AAdagK.jpg`,
          },
        ],
      },
    })
  })
  const publicDir = await aPublicDir()

  const data = await syncXPosts({
    token: 'test-token',
    data: { newestId: '100', posts: [] },
    publicDir,
    tweetsUrl: `${x.baseUrl}/tweets`,
  }).finally(x.close)

  const saved = await sharp(
    path.join(publicDir, 'x-files/201-HWd4BTVa8AAdagK.webp')
  ).metadata()
  assert.deepEqual(
    [data.posts[0].images, saved.format, saved.width],
    [['/x-files/201-HWd4BTVa8AAdagK.webp'], 'webp', 1080]
  )
})

test('every page of new tweets is read', async () => {
  const x = await serve((request, response, baseUrl) => {
    const token = new URL(request.url ?? '', baseUrl).searchParams.get(
      'pagination_token'
    )
    if (token === 'page-2') {
      return json(response, {
        data: [
          { id: '201', text: 'Older', created_at: '2026-12-26T00:00:00.000Z' },
        ],
        meta: {},
      })
    }
    json(response, {
      data: [
        { id: '202', text: 'Newer', created_at: '2026-12-27T00:00:00.000Z' },
      ],
      meta: { next_token: 'page-2' },
    })
  })

  const data = await syncXPosts({
    token: 'test-token',
    data: { newestId: '100', posts: [] },
    publicDir: await aPublicDir(),
    tweetsUrl: `${x.baseUrl}/tweets`,
  }).finally(x.close)

  assert.deepEqual(
    data.posts.map((post) => post.text),
    ['Newer', 'Older']
  )
})

test('a photo that cannot be downloaded fails the sync, so the post is read again next time', async () => {
  mock.method(console, 'warn', () => {})
  const x = await serve((request, response, baseUrl) => {
    if (request.url === '/media/Gone.jpg') {
      response.statusCode = 404
      return response.end()
    }
    json(response, {
      data: [
        {
          id: '201',
          text: 'a photo',
          created_at: '2026-12-26T00:00:00.000Z',
          attachments: { media_keys: ['3_1'] },
        },
      ],
      includes: {
        media: [
          { media_key: '3_1', type: 'photo', url: `${baseUrl}/media/Gone.jpg` },
        ],
      },
    })
  })

  await assert.rejects(
    syncXPosts({
      token: 'test-token',
      data: { newestId: '100', posts: [] },
      publicDir: await aPublicDir(),
      tweetsUrl: `${x.baseUrl}/tweets`,
      retry: fastRetry,
    }).finally(x.close),
    /Gone\.jpg/
  )
})

test('errors reported with a 200 status fail the sync', async () => {
  const x = await serve((_request, response) => {
    json(response, { errors: [{ title: 'Authorization Error' }] })
  })

  await assert.rejects(
    syncXPosts({
      token: 'test-token',
      data: { newestId: '100', posts: [] },
      publicDir: await aPublicDir(),
      tweetsUrl: `${x.baseUrl}/tweets`,
    }).finally(x.close),
    {
      message:
        'X returned errors instead of posts: [{"title":"Authorization Error"}]',
    }
  )
})

test('a rejected token fails the sync', async () => {
  mock.method(console, 'warn', () => {})
  const x = await serve((_request, response) => {
    response.statusCode = 401
    response.end()
  })

  await assert.rejects(
    syncXPosts({
      token: 'expired-token',
      data: { newestId: '100', posts: [] },
      publicDir: await aPublicDir(),
      tweetsUrl: `${x.baseUrl}/tweets`,
      retry: fastRetry,
    }).finally(x.close),
    /Failed to fetch/
  )
})
