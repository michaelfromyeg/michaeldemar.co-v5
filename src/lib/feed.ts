import { Feed } from 'feed'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkHtml from 'remark-html'
import remarkGfm from 'remark-gfm'

export const SITE_URL = 'https://michaeldemar.co'
export const BLOG_FEED_PATH = '/feed.xml'
export const EVERYTHING_FEED_PATH = '/feed/all.xml'

const author = {
  name: 'Michael DeMarco',
  email: 'michaelfromyeg@gmail.com',
  link: SITE_URL,
}

// One published thing, whatever it is and wherever it lives. Every source
// (blog, design, travel, YouTube, Instagram) is mapped to this, so the
// feeds only ever deal with one shape.
export interface FeedEntry {
  // Shown as the item's category, so readers can filter a mixed feed.
  source: string
  // Canonical link, absolute.
  url: string
  title: string
  description: string
  // Body in Markdown; site-relative links and images are allowed.
  markdown: string
  date: Date
  // Site-relative or absolute.
  image?: string
}

interface BlogPostInput {
  slug: string
  title: string
  description: string
  status: string
  publishedDate: string
  content: string
  coverImage?: string | null
}

interface DesignProjectInput {
  slug: string
  title: string
  description: string
  publishedDate: string | null
  content?: string
  coverImage?: string | null
  images: Array<{ url: string; alt?: string; caption?: string }>
}

interface TravelItineraryInput {
  slug: string
  title: string
  description: string
  endDate: string
  content?: string
  coverImage?: string | null
}

interface YouTubeVideoInput {
  url: string
  title: string
  description: string
  publishedDate: string
  thumbnail: string
}

interface InstagramPostInput {
  url: string
  caption: string
  publishedDate: string
  image: string | null
}

export function blogEntries(posts: BlogPostInput[]): FeedEntry[] {
  return posts
    .filter((post) => post.status === 'Published')
    .map((post) => ({
      source: 'Blog',
      url: `${SITE_URL}/blog/${post.slug}`,
      title: post.title,
      description: post.description,
      markdown: post.content,
      date: new Date(post.publishedDate),
      image: post.coverImage ?? undefined,
    }))
}

export function designEntries(projects: DesignProjectInput[]): FeedEntry[] {
  return projects.flatMap((project) => {
    if (!project.publishedDate) return []
    // Captions and file names come from Notion, so escape what would end the
    // alt text early and use <...> so a URL may contain spaces or parentheses.
    const gallery = project.images
      .map((image) => {
        const alt = (image.caption || image.alt || '').replace(
          /[[\]\\]/g,
          '\\$&'
        )
        return `![${alt}](<${image.url}>)`
      })
      .join('\n\n')
    return {
      source: 'Design',
      url: `${SITE_URL}/design/${project.slug}`,
      title: project.title,
      description: project.description,
      markdown: [project.content ?? '', gallery].filter(Boolean).join('\n\n'),
      date: new Date(project.publishedDate),
      image: project.coverImage ?? undefined,
    }
  })
}

// Itineraries have no publish date in Notion; the day the trip ended is the
// closest thing to when it became something to share.
export function travelEntries(
  itineraries: TravelItineraryInput[]
): FeedEntry[] {
  return itineraries.map((itinerary) => ({
    source: 'Travel',
    url: `${SITE_URL}/travel/${itinerary.slug}`,
    title: itinerary.title,
    description: itinerary.description,
    markdown: itinerary.content ?? '',
    date: new Date(itinerary.endDate),
    image: itinerary.coverImage ?? undefined,
  }))
}

// Backslash-escapes every ASCII punctuation character, which CommonMark
// renders as the literal character, so plain text survives the Markdown
// renderer as written. Leading spaces go too: four of them would start a
// code block.
function plainTextToMarkdown(text: string): string {
  return text
    .split('\n')
    .map((line) => line.trimStart().replace(/[!-/:-@[-`{-~]/g, '\\$&'))
    .join('  \n')
}

// A video's body is its thumbnail, linked to the video, above its description.
// YouTube descriptions are plain text, so they are escaped rather than read
// as Markdown, and each line break is kept as one.
export function youtubeEntries(videos: YouTubeVideoInput[]): FeedEntry[] {
  return videos.map((video) => ({
    source: 'YouTube',
    url: video.url,
    title: video.title,
    description: video.description.split('\n')[0] || video.title,
    markdown: [
      `[![](<${video.thumbnail}>)](<${video.url}>)`,
      plainTextToMarkdown(video.description),
    ]
      .filter(Boolean)
      .join('\n\n'),
    date: new Date(video.publishedDate),
    image: video.thumbnail,
  }))
}

const INSTAGRAM_TITLE_LENGTH = 80

// Instagram posts have no title, so the start of the caption stands in: its
// first line, cut at a word boundary if it runs long.
function instagramTitle(caption: string): string {
  const firstLine = caption.trim().split('\n')[0]
  if (!firstLine) return 'Instagram post'
  if (firstLine.length <= INSTAGRAM_TITLE_LENGTH) return firstLine
  const cut = firstLine.slice(0, INSTAGRAM_TITLE_LENGTH)
  const lastSpace = cut.lastIndexOf(' ')
  return `${lastSpace > 0 ? cut.slice(0, lastSpace) : cut}...`
}

// A post's body is its cover image, linked to the post, above its caption.
// Only the cover is shown: the rest of a carousel is one click away.
export function instagramEntries(posts: InstagramPostInput[]): FeedEntry[] {
  return posts.map((post) => {
    const title = instagramTitle(post.caption)
    return {
      source: 'Instagram',
      url: post.url,
      title,
      description: title,
      markdown: [
        post.image ? `[![](<${post.image}>)](<${post.url}>)` : '',
        plainTextToMarkdown(post.caption),
      ]
        .filter(Boolean)
        .join('\n\n'),
      date: new Date(post.publishedDate),
      image: post.image ?? undefined,
    }
  })
}

function absoluteUrl(url: string): string {
  return new URL(url, SITE_URL).toString()
}

const imageTypes: Record<string, string> = {
  webp: 'image/webp',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
}

function imageType(url: string): string | undefined {
  const extension = new URL(url).pathname.split('.').pop()?.toLowerCase()
  return extension ? imageTypes[extension] : undefined
}

// Feed readers render items away from the site, so site-relative links and
// images in the body have to be made absolute. Matching on the rendered HTML
// is safe because remark-html always double-quotes attributes and escapes
// quotes inside text and code, so only real attributes can match.
async function markdownToFeedHtml(markdown: string): Promise<string> {
  const html = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkHtml)
    .process(markdown)
  return html
    .toString()
    .replace(/\b(src|href)="\/(?!\/)/g, (_match, attribute) => {
      return `${attribute}="${SITE_URL}/`
    })
}

interface FeedOptions {
  title: string
  description: string
  // Path the feed is served from, e.g. /feed.xml
  path: string
  entries: FeedEntry[]
}

export async function buildFeed(options: FeedOptions): Promise<Feed> {
  const feed = new Feed({
    title: options.title,
    description: options.description,
    id: SITE_URL,
    link: SITE_URL,
    language: 'en',
    image: `${SITE_URL}/og-image.png`,
    favicon: `${SITE_URL}/favicon.ico`,
    copyright: `All rights reserved ${new Date().getFullYear()}, Michael DeMarco`,
    generator: 'Feed for Node.js',
    feedLinks: {
      rss2: `${SITE_URL}${options.path}`,
    },
    author,
  })

  // The feed library would publish "Invalid Date" as the pubDate, which
  // readers then misorder or drop; a missing date in Notion should stop the
  // build instead.
  for (const entry of options.entries) {
    if (Number.isNaN(entry.date.getTime())) {
      throw new Error(`Feed entry has no valid date: ${entry.url}`)
    }
  }

  const newestFirst = [...options.entries].sort(
    (a, b) => b.date.getTime() - a.date.getTime()
  )
  const bodies = await Promise.all(
    newestFirst.map((entry) => markdownToFeedHtml(entry.markdown))
  )

  newestFirst.forEach((entry, index) => {
    const image = entry.image ? absoluteUrl(entry.image) : undefined
    feed.addItem({
      title: entry.title,
      id: entry.url,
      link: entry.url,
      description: entry.description,
      content: bodies[index],
      author: [author],
      date: entry.date,
      category: [{ name: entry.source }],
      image: image ? { url: image, type: imageType(image) } : undefined,
    })
  })

  return feed
}

export function buildBlogFeed(posts: BlogPostInput[]): Promise<Feed> {
  return buildFeed({
    title: "Michael DeMarco's Blog",
    description: 'Thoughts on software engineering, technology, and life',
    path: BLOG_FEED_PATH,
    entries: blogEntries(posts),
  })
}

export function buildEverythingFeed(content: {
  posts: BlogPostInput[]
  projects: DesignProjectInput[]
  itineraries: TravelItineraryInput[]
  videos: YouTubeVideoInput[]
  instagramPosts: InstagramPostInput[]
}): Promise<Feed> {
  return buildFeed({
    title: 'Michael DeMarco: Everything',
    description:
      'Everything Michael DeMarco publishes: blog posts, design projects, travel itineraries, videos and Instagram posts',
    path: EVERYTHING_FEED_PATH,
    entries: [
      ...blogEntries(content.posts),
      ...designEntries(content.projects),
      ...travelEntries(content.itineraries),
      ...youtubeEntries(content.videos),
      ...instagramEntries(content.instagramPosts),
    ],
  })
}
