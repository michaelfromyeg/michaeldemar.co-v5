// Adds posts made since the last run to src/data/x.json and their photos to
// public/x-files/. Not part of prebuild: X's login token changes every couple
// of hours and each post read costs money, so this runs where the login is
// kept, and its output is committed.
//   X_ACCESS_TOKEN=... npm run sync-x
import fs from 'fs/promises'
import path from 'path'
import { syncXPosts } from '../src/lib/x-sync'
import type { XData } from '../src/lib/x'

const DATA_PATH = path.join(process.cwd(), 'src/data/x.json')

async function main() {
  const token = process.env.X_ACCESS_TOKEN
  if (!token) {
    throw new Error('Missing X_ACCESS_TOKEN environment variable')
  }

  const before: XData = JSON.parse(await fs.readFile(DATA_PATH, 'utf8'))
  const after = await syncXPosts({
    token,
    data: before,
    publicDir: path.join(process.cwd(), 'public'),
  })

  // Written even when no post changed, so `newestId` moves past replies that
  // were read and skipped and they are not paid for again.
  await fs.writeFile(DATA_PATH, JSON.stringify(after, null, 2) + '\n')
  const beforeText = new Map(before.posts.map((post) => [post.id, post.text]))
  const added = after.posts.filter((post) => !beforeText.has(post.id))
  const extended = after.posts.filter(
    (post) => beforeText.has(post.id) && beforeText.get(post.id) !== post.text
  )
  console.log(
    `X sync: ${added.length} new posts, ${extended.length} threads continued, newest tweet read ${after.newestId}`
  )
}

main().catch((error) => {
  console.error('Error syncing posts from X:', error)
  process.exit(1)
})
