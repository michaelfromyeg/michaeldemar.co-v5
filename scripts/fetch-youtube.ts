import fs from 'fs/promises'
import path from 'path'
import { fetchYouTubeVideos } from '../src/lib/youtube'

const OUTPUT_PATH = path.join(process.cwd(), 'src/data/youtube.json')

async function main() {
  console.log('Fetching videos from YouTube...')
  try {
    const videos = await fetchYouTubeVideos()
    await fs.writeFile(OUTPUT_PATH, JSON.stringify({ videos }, null, 2) + '\n')
    console.log(`Found ${videos.length} videos`)
  } catch (error) {
    // YouTube's feed endpoint returns 503 now and then. That must not block
    // publishing a blog post, so the build carries on with the committed
    // snapshot: the feed is at worst missing the newest video until the next
    // build.
    console.warn(
      'WARNING: could not refresh YouTube videos; keeping the committed src/data/youtube.json.',
      error instanceof Error ? error.message : error
    )
  }
}

main()
