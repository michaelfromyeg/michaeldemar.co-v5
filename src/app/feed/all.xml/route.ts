import { buildEverythingFeed } from '@/lib/feed'
import blogData from '@/data/blog.json'
import designData from '@/data/design.json'
import travelData from '@/data/travel.json'
import youtubeData from '@/data/youtube.json'
import instagramData from '@/data/instagram.json'
import xData from '@/data/x.json'

export async function GET() {
  const feed = await buildEverythingFeed({
    posts: blogData.posts,
    projects: designData.projects,
    itineraries: travelData.itineraries,
    videos: youtubeData.videos,
    instagramPosts: instagramData.posts,
    xPosts: xData.posts,
  })
  return new Response(feed.rss2(), {
    headers: {
      'Content-Type': 'application/xml',
    },
  })
}

// This ensures the feed is statically generated at build time
export const dynamic = 'force-static'
