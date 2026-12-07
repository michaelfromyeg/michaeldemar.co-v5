import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { fetchWithRetry, redactUrl } from './fetch'

test('redactUrl drops the AWS signing parameters from a presigned S3 URL', () => {
  const url =
    'https://prod-files-secure.s3.us-west-2.amazonaws.com/abc/def/photo.jpg' +
    '?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=ASIAEXAMPLE' +
    '&X-Amz-Security-Token=SESSIONTOKEN&X-Amz-Signature=deadbeef' +
    '&X-Amz-SignedHeaders=host&x-id=GetObject'

  assert.equal(
    redactUrl(url),
    'https://prod-files-secure.s3.us-west-2.amazonaws.com/abc/def/photo.jpg?x-id=GetObject'
  )
})

test('redactUrl matches signing parameters case-insensitively', () => {
  const url = 'https://bucket.s3.amazonaws.com/a.png?x-amz-signature=deadbeef'

  assert.equal(redactUrl(url), 'https://bucket.s3.amazonaws.com/a.png')
})

test('redactUrl leaves URLs without signing parameters unchanged', () => {
  const url = 'https://images.unsplash.com/photo-1?ixlib=rb-4.0.3&w=3600'

  assert.equal(redactUrl(url), url)
})

test('fetchWithRetry keeps the signature out of retry warnings and its final error', async () => {
  const server = createServer((_req, res) => {
    res.statusCode = 500
    res.end()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  const url = `http://127.0.0.1:${port}/photo.jpg?X-Amz-Security-Token=SESSIONTOKEN&X-Amz-Signature=deadbeef`
  const warn = mock.method(console, 'warn', () => {})

  let thrown: unknown
  try {
    await fetchWithRetry(url, {
      maxRetries: 2,
      backoff: { initial: 1, max: 1, factor: 1 },
    })
  } catch (error) {
    thrown = error
  } finally {
    warn.mock.restore()
    server.close()
  }

  const logged = [
    ...warn.mock.calls.flatMap((call) => call.arguments.map(String)),
    thrown instanceof Error ? thrown.message : String(thrown),
  ].join('\n')
  assert.equal(
    logged,
    `Fetch attempt 1 failed for http://127.0.0.1:${port}/photo.jpg. Retrying in 1ms...\n` +
      'HTTP error! status: 500\n' +
      `Failed to fetch http://127.0.0.1:${port}/photo.jpg after 2 attempts`
  )
})
