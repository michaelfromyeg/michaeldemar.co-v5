import { XMLParser } from 'fast-xml-parser'
import { FetchError, fetchWithRetry } from './notion/fetch'

// youtube.com/@michaelfromyeg. YouTube's feed endpoint only takes the
// channel ID, not the handle.
const CHANNEL_ID = 'UCohoNm6NqDAetXX6MiaV_RQ'
export const YOUTUBE_FEED_URL = `https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}`

export interface YouTubeVideo {
  id: string
  url: string
  title: string
  description: string
  publishedDate: string
  thumbnail: string
}

interface AtomEntry {
  'yt:videoId'?: string
  title?: string
  published?: string
  'media:group'?: {
    'media:description'?: string
    'media:thumbnail'?: { '@_url'?: string }
  }
}

// Parses a channel's Atom feed, which lists its 15 most recent videos.
export function parseYouTubeFeed(xml: string): YouTubeVideo[] {
  const parser = new XMLParser({
    ignoreAttributes: false,
    isArray: (name) => name === 'entry',
    // Titles like "2024" must stay strings.
    parseTagValue: false,
  })
  const feed = parser.parse(xml).feed
  // YouTube answers errors with an HTML page, so a 200 is not proof of a feed.
  if (!feed) throw new Error('YouTube response is not an Atom feed')

  const entries: AtomEntry[] = feed.entry ?? []
  return entries.map((entry) => {
    const id = entry['yt:videoId']
    const thumbnail = entry['media:group']?.['media:thumbnail']?.['@_url']
    if (
      typeof id !== 'string' ||
      typeof entry.title !== 'string' ||
      typeof entry.published !== 'string' ||
      typeof thumbnail !== 'string'
    ) {
      throw new Error(
        `YouTube feed entry is missing its id, title, publish date or thumbnail: ${JSON.stringify(entry)}`
      )
    }
    return {
      id,
      url: `https://www.youtube.com/watch?v=${id}`,
      title: entry.title,
      description: entry['media:group']?.['media:description'] ?? '',
      publishedDate: entry.published,
      thumbnail,
    }
  })
}

export type YouTubeFetchResult =
  | { status: 'ok'; videos: YouTubeVideo[] }
  | { status: 'unavailable'; reason: string }

// "unavailable" means YouTube could not be reached, or its last answer after
// retrying was a server error, a timeout or a rate limit: a passing condition
// the caller can ride out. Anything that will not fix itself (another 4xx such
// as a wrong channel ID, or a response that no longer parses) throws instead.
export async function fetchYouTubeVideos(
  feedUrl: string = YOUTUBE_FEED_URL,
  retry?: Parameters<typeof fetchWithRetry>[1]
): Promise<YouTubeFetchResult> {
  let response: Response
  try {
    response = await fetchWithRetry(feedUrl, retry)
  } catch (error) {
    if (!(error instanceof FetchError)) throw error
    const status =
      error.cause instanceof FetchError
        ? error.cause.response?.status
        : undefined
    const passing =
      status === undefined || status >= 500 || status === 408 || status === 429
    if (!passing) throw error
    return { status: 'unavailable', reason: error.message }
  }
  return { status: 'ok', videos: parseYouTubeFeed(await response.text()) }
}
