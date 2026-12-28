import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { syncInstagramPosts } from './instagram'

const fastRetry = { maxRetries: 2, backoff: { initial: 1, max: 1, factor: 1 } }

// Stands in for both Instagram's API and its image CDN. The handler gets the
// server's own base URL so a response can point image URLs back at it.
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
  return fs.mkdtemp(path.join(os.tmpdir(), 'instagram-test-'))
}

function aJpeg(width: number) {
  return sharp({
    create: { width, height: 10, channels: 3, background: '#c00' },
  })
    .jpeg()
    .toBuffer()
}

function json(response: ServerResponse, body: unknown) {
  response.setHeader('Content-Type', 'application/json')
  response.end(JSON.stringify(body))
}

test('a post is returned with its link, caption, publish date and saved cover image', async () => {
  const jpeg = await aJpeg(40)
  const instagram = await serve((request, response, baseUrl) => {
    if (request.url?.startsWith('/cover.jpg')) return response.end(jpeg)
    json(response, {
      data: [
        {
          id: '111',
          caption: 'Line one\nLine two',
          media_type: 'CAROUSEL_ALBUM',
          media_url: `${baseUrl}/cover.jpg`,
          permalink: 'https://www.instagram.com/p/ABC/',
          timestamp: '2026-12-13T02:06:43+0000',
        },
      ],
      paging: { cursors: { after: 'end' } },
    })
  })
  const publicDir = await aPublicDir()

  const result = await syncInstagramPosts({
    token: 'test-token',
    publicDir,
    mediaUrl: `${instagram.baseUrl}/media`,
  }).finally(instagram.close)

  assert.deepEqual(result, {
    status: 'ok',
    posts: [
      {
        id: '111',
        url: 'https://www.instagram.com/p/ABC/',
        caption: 'Line one\nLine two',
        publishedDate: '2026-12-13T02:06:43.000Z',
        image: '/instagram-files/111.webp',
      },
    ],
  })
})

test('the cover image is saved as WebP no wider than 1080 pixels', async () => {
  const jpeg = await aJpeg(2000)
  const instagram = await serve((request, response, baseUrl) => {
    if (request.url?.startsWith('/cover.jpg')) return response.end(jpeg)
    json(response, {
      data: [
        {
          id: '111',
          media_type: 'IMAGE',
          media_url: `${baseUrl}/cover.jpg`,
          permalink: 'https://www.instagram.com/p/ABC/',
          timestamp: '2026-12-13T02:06:43+0000',
        },
      ],
    })
  })
  const publicDir = await aPublicDir()

  await syncInstagramPosts({
    token: 'test-token',
    publicDir,
    mediaUrl: `${instagram.baseUrl}/media`,
  }).finally(instagram.close)

  const saved = await sharp(
    path.join(publicDir, 'instagram-files', '111.webp')
  ).metadata()
  assert.deepEqual(
    { format: saved.format, width: saved.width },
    { format: 'webp', width: 1080 }
  )
})

test('a cover image already on disk is kept and not downloaded again', async () => {
  let imageRequests = 0
  const instagram = await serve((request, response, baseUrl) => {
    if (request.url?.startsWith('/cover.jpg')) {
      imageRequests += 1
      return response.end()
    }
    json(response, {
      data: [
        {
          id: '111',
          media_type: 'IMAGE',
          media_url: `${baseUrl}/cover.jpg`,
          permalink: 'https://www.instagram.com/p/ABC/',
          timestamp: '2026-12-13T02:06:43+0000',
        },
      ],
    })
  })
  const publicDir = await aPublicDir()
  await fs.mkdir(path.join(publicDir, 'instagram-files'))
  await fs.writeFile(
    path.join(publicDir, 'instagram-files', '111.webp'),
    'committed image'
  )

  await syncInstagramPosts({
    token: 'test-token',
    publicDir,
    mediaUrl: `${instagram.baseUrl}/media`,
  }).finally(instagram.close)

  assert.deepEqual(
    {
      imageRequests,
      file: await fs.readFile(
        path.join(publicDir, 'instagram-files', '111.webp'),
        'utf8'
      ),
    },
    { imageRequests: 0, file: 'committed image' }
  )
})

test("a video's cover is its thumbnail, not the video file", async () => {
  const jpeg = await aJpeg(40)
  const requested: string[] = []
  const instagram = await serve((request, response, baseUrl) => {
    if (!request.url?.startsWith('/media')) {
      requested.push(request.url ?? '')
      return response.end(jpeg)
    }
    json(response, {
      data: [
        {
          id: '222',
          media_type: 'VIDEO',
          media_url: `${baseUrl}/video.mp4`,
          thumbnail_url: `${baseUrl}/thumbnail.jpg`,
          permalink: 'https://www.instagram.com/reel/XYZ/',
          timestamp: '2026-12-13T02:06:43+0000',
        },
      ],
    })
  })

  await syncInstagramPosts({
    token: 'test-token',
    publicDir: await aPublicDir(),
    mediaUrl: `${instagram.baseUrl}/media`,
  }).finally(instagram.close)

  assert.deepEqual(requested, ['/thumbnail.jpg'])
})

test('a post whose cover cannot be downloaded is still listed, without an image', async () => {
  const instagram = await serve((request, response, baseUrl) => {
    if (request.url?.startsWith('/cover.jpg')) {
      response.statusCode = 404
      return response.end()
    }
    json(response, {
      data: [
        {
          id: '111',
          media_type: 'IMAGE',
          media_url: `${baseUrl}/cover.jpg`,
          permalink: 'https://www.instagram.com/p/ABC/',
          timestamp: '2026-12-13T02:06:43+0000',
        },
      ],
    })
  })
  const warn = mock.method(console, 'warn', () => {})

  const result = await syncInstagramPosts({
    token: 'test-token',
    publicDir: await aPublicDir(),
    mediaUrl: `${instagram.baseUrl}/media`,
    retry: fastRetry,
  }).finally(() => {
    warn.mock.restore()
    instagram.close()
  })

  assert.deepEqual(
    result.status === 'ok' && result.posts.map((post) => post.image),
    [null]
  )
})

test('every page of posts is read, in order', async () => {
  const instagram = await serve((request, response, baseUrl) => {
    const after = new URL(request.url ?? '', baseUrl).searchParams.get('after')
    if (after === 'page-2') {
      return json(response, {
        data: [
          {
            id: '2',
            permalink: 'https://www.instagram.com/p/OLDER/',
            timestamp: '2018-01-01T03:24:41+0000',
          },
        ],
        paging: { cursors: { after: 'end' } },
      })
    }
    json(response, {
      data: [
        {
          id: '1',
          permalink: 'https://www.instagram.com/p/NEWER/',
          timestamp: '2026-12-13T02:06:43+0000',
        },
      ],
      paging: {
        cursors: { after: 'page-2' },
        next: `${baseUrl}/media?after=page-2`,
      },
    })
  })

  const result = await syncInstagramPosts({
    token: 'test-token',
    publicDir: await aPublicDir(),
    mediaUrl: `${instagram.baseUrl}/media`,
  }).finally(instagram.close)

  assert.deepEqual(
    result.status === 'ok' && result.posts.map((post) => post.url),
    ['https://www.instagram.com/p/NEWER/', 'https://www.instagram.com/p/OLDER/']
  )
})

test('a paging cursor that repeats fails instead of fetching forever', async () => {
  const instagram = await serve((_request, response, baseUrl) => {
    json(response, {
      data: [
        {
          id: '1',
          permalink: 'https://www.instagram.com/p/SAME/',
          timestamp: '2026-12-13T02:06:43+0000',
        },
      ],
      paging: {
        cursors: { after: 'stuck' },
        next: `${baseUrl}/media?after=stuck`,
      },
    })
  })

  await assert.rejects(
    syncInstagramPosts({
      token: 'test-token',
      publicDir: await aPublicDir(),
      mediaUrl: `${instagram.baseUrl}/media`,
    }).finally(instagram.close),
    { message: 'Instagram repeated the paging cursor stuck' }
  )
})

test('an empty list of posts fails instead of emptying the feed', async () => {
  const instagram = await serve((_request, response) => {
    json(response, { data: [] })
  })

  await assert.rejects(
    syncInstagramPosts({
      token: 'test-token',
      publicDir: await aPublicDir(),
      mediaUrl: `${instagram.baseUrl}/media`,
    }).finally(instagram.close),
    {
      message:
        'Instagram returned no posts. INSTAGRAM_ACCESS_TOKEN may have lost its instagram_basic permission.',
    }
  )
})

test('the token is sent as a bearer header and kept out of the URL', async () => {
  const seen: { authorization?: string; url?: string }[] = []
  const instagram = await serve((request, response) => {
    seen.push({
      authorization: request.headers.authorization,
      url: request.url,
    })
    json(response, {
      data: [
        {
          id: '1',
          permalink: 'https://www.instagram.com/p/ABC/',
          timestamp: '2026-12-13T02:06:43+0000',
        },
      ],
    })
  })

  await syncInstagramPosts({
    token: 'test-token',
    publicDir: await aPublicDir(),
    mediaUrl: `${instagram.baseUrl}/media`,
  }).finally(instagram.close)

  assert.deepEqual(seen, [
    {
      authorization: 'Bearer test-token',
      url: '/media?fields=id%2Ccaption%2Cmedia_type%2Cmedia_url%2Cthumbnail_url%2Cpermalink%2Ctimestamp&limit=100',
    },
  ])
})

test('Instagram answering 503 on every attempt is reported as unavailable', async () => {
  const instagram = await serve((_request, response) => {
    response.statusCode = 503
    response.end()
  })
  const warn = mock.method(console, 'warn', () => {})

  const result = await syncInstagramPosts({
    token: 'test-token',
    publicDir: await aPublicDir(),
    mediaUrl: `${instagram.baseUrl}/media`,
    retry: fastRetry,
  }).finally(() => {
    warn.mock.restore()
    instagram.close()
  })

  assert.deepEqual(result, {
    status: 'unavailable',
    reason: `Failed to fetch ${instagram.baseUrl}/media?fields=id%2Ccaption%2Cmedia_type%2Cmedia_url%2Cthumbnail_url%2Cpermalink%2Ctimestamp&limit=100 after 2 attempts`,
  })
})

test('a rejected token fails with a message pointing at the token', async () => {
  const instagram = await serve((_request, response) => {
    response.statusCode = 401
    response.end()
  })
  const warn = mock.method(console, 'warn', () => {})

  const syncing = syncInstagramPosts({
    token: 'revoked-token',
    publicDir: await aPublicDir(),
    mediaUrl: `${instagram.baseUrl}/media`,
    retry: fastRetry,
  }).finally(() => {
    warn.mock.restore()
    instagram.close()
  })

  await assert.rejects(syncing, {
    message:
      'Instagram refused the request (HTTP 401). INSTAGRAM_ACCESS_TOKEN may have been revoked or lost its instagram_basic permission.',
  })
})

test('a post without a permalink is rejected and named', async () => {
  const instagram = await serve((_request, response) => {
    json(response, {
      data: [{ id: '111', timestamp: '2026-12-13T02:06:43+0000' }],
    })
  })

  const syncing = syncInstagramPosts({
    token: 'test-token',
    publicDir: await aPublicDir(),
    mediaUrl: `${instagram.baseUrl}/media`,
  }).finally(instagram.close)

  await assert.rejects(syncing, {
    message:
      'Instagram post is missing its id, permalink or timestamp: {"id":"111","timestamp":"2026-12-13T02:06:43+0000"}',
  })
})
