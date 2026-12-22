import { buildBlogFeed } from '@/lib/feed'
import blogData from '@/data/blog.json'

export async function GET() {
  const feed = await buildBlogFeed(blogData.posts)
  return new Response(feed.rss2(), {
    headers: {
      'Content-Type': 'application/xml',
    },
  })
}

// This ensures the feed is statically generated at build time
export const dynamic = 'force-static'
