import { test } from 'node:test'
import assert from 'node:assert/strict'
import { toPublicSubdomains, type CloudflareRecord } from './public-subdomains'

function record(overrides: Partial<CloudflareRecord> = {}): CloudflareRecord {
  return {
    name: 'blog.example.com',
    type: 'CNAME',
    content: 'example.github.io',
    proxied: true,
    ...overrides,
  }
}

function names(records: CloudflareRecord[]) {
  return toPublicSubdomains(records, 'example.com').map((s) => s.name)
}

test('lists public records with the root first, then alphabetically', () => {
  const records = [
    record({ name: 'zeta.example.com' }),
    record({ name: 'example.com', type: 'A', content: '76.76.21.21' }),
    record({ name: 'alpha.example.com' }),
  ]

  assert.deepEqual(names(records), ['@', 'alpha', 'zeta'])
})

test('drops wildcard records', () => {
  const records = [
    record({ name: '*.lab.example.com', type: 'A', content: '203.0.113.7' }),
  ]

  assert.deepEqual(names(records), [])
})

test('drops records pointing at Tailscale (CGNAT) addresses', () => {
  const records = [
    record({ name: 'nas.example.com', type: 'A', content: '100.79.154.102' }),
  ]

  assert.deepEqual(names(records), [])
})

test('drops records pointing at RFC 1918 addresses', () => {
  const records = [
    record({ name: 'router.example.com', type: 'A', content: '192.168.1.1' }),
  ]

  assert.deepEqual(names(records), [])
})

test('drops records pointing at IPv6 unique-local addresses', () => {
  const records = [
    record({
      name: 'box.example.com',
      type: 'AAAA',
      content: 'fd7a:115c:a1e0::1',
    }),
  ]

  assert.deepEqual(names(records), [])
})

test('keeps records pointing at public IPs just outside the CGNAT range', () => {
  const records = [
    record({ name: 'vps.example.com', type: 'A', content: '100.128.0.1' }),
  ]

  assert.deepEqual(names(records), ['vps'])
})

test('drops non-web record types such as MX and TXT', () => {
  const records = [
    record({ name: 'example.com', type: 'MX', content: 'mail.example.com' }),
    record({ name: 'example.com', type: 'TXT', content: 'v=spf1 -all' }),
  ]

  assert.deepEqual(names(records), [])
})
