import './load-env'
import fs from 'fs/promises'
import path from 'path'
import { syncInstagramPosts } from '../src/lib/instagram'

const OUTPUT_PATH = path.join(process.cwd(), 'src/data/instagram.json')

async function main() {
  const token = process.env.INSTAGRAM_ACCESS_TOKEN
  if (!token) {
    throw new Error('Missing INSTAGRAM_ACCESS_TOKEN environment variable')
  }

  console.log('Fetching posts from Instagram...')
  const result = await syncInstagramPosts({
    token,
    publicDir: path.join(process.cwd(), 'public'),
  })

  if (result.status === 'unavailable') {
    // Same trade-off as fetch-youtube: an Instagram outage must not block
    // publishing, so the build carries on with the committed snapshot.
    console.warn(
      `WARNING: could not refresh Instagram posts; keeping the committed src/data/instagram.json. ${result.reason}`
    )
    return
  }

  await fs.writeFile(
    OUTPUT_PATH,
    JSON.stringify({ posts: result.posts }, null, 2) + '\n'
  )
  console.log(`Found ${result.posts.length} posts`)
}

main().catch((error) => {
  console.error('Error fetching Instagram posts:', error)
  process.exit(1)
})
