import fs from 'fs/promises'
import path from 'path'
import { fetchYouTubeVideos } from '../src/lib/youtube'

const OUTPUT_PATH = path.join(process.cwd(), 'src/data/youtube.json')

async function main() {
  console.log('Fetching videos from YouTube...')
  const result = await fetchYouTubeVideos()

  if (result.status === 'unavailable') {
    // YouTube's feed endpoint returns 503 now and then. That must not block
    // publishing a blog post, so the build carries on with the committed
    // snapshot: the feed is at worst missing the newest video until the next
    // build.
    console.warn(
      `WARNING: could not refresh YouTube videos; keeping the committed src/data/youtube.json. ${result.reason}`
    )
    return
  }

  await fs.writeFile(
    OUTPUT_PATH,
    JSON.stringify({ videos: result.videos }, null, 2) + '\n'
  )
  console.log(`Found ${result.videos.length} videos`)
}

main().catch((error) => {
  console.error('Error fetching YouTube videos:', error)
  process.exit(1)
})
