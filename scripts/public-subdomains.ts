import { BlockList, isIP } from 'net'

export interface CloudflareRecord {
  name: string
  type: string
  content: string
  proxied: boolean
}

export interface SubdomainInfo {
  name: string
  type: string
  active: boolean
  proxied: boolean
  target?: string
}

// Addresses nobody on the internet can reach: RFC 1918, CGNAT (Tailscale),
// loopback, link-local, and IPv6 unique-local (Tailscale's fd7a::/48 included).
const unreachable = new BlockList()
unreachable.addSubnet('10.0.0.0', 8, 'ipv4')
unreachable.addSubnet('172.16.0.0', 12, 'ipv4')
unreachable.addSubnet('192.168.0.0', 16, 'ipv4')
unreachable.addSubnet('100.64.0.0', 10, 'ipv4')
unreachable.addSubnet('127.0.0.0', 8, 'ipv4')
unreachable.addSubnet('169.254.0.0', 16, 'ipv4')
unreachable.addSubnet('fc00::', 7, 'ipv6')
unreachable.addSubnet('fe80::', 10, 'ipv6')
unreachable.addAddress('::1', 'ipv6')

function pointsAtPrivateAddress(record: CloudflareRecord) {
  const family = isIP(record.content)
  if (family === 0) return false
  return unreachable.check(record.content, family === 4 ? 'ipv4' : 'ipv6')
}

// The /subdomains page is public, so only list records a visitor could open:
// web-facing record types, no wildcards, and no private-network (e.g. homelab) hosts.
export function toPublicSubdomains(
  records: CloudflareRecord[],
  domain: string
): SubdomainInfo[] {
  return records
    .filter((record) => ['A', 'AAAA', 'CNAME'].includes(record.type))
    .filter((record) => !record.name.includes('*'))
    .filter((record) => !pointsAtPrivateAddress(record))
    .map((record) => ({
      name:
        record.name === domain ? '@' : record.name.replace(`.${domain}`, ''),
      type: record.type,
      active: true,
      proxied: record.proxied,
      target: record.content,
    }))
    .sort((a, b) => {
      if (a.name === '@') return -1
      if (b.name === '@') return 1
      return a.name.localeCompare(b.name)
    })
}
