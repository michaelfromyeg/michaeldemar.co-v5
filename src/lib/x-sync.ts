import fs from 'fs/promises'
import path from 'path'
import sharp from 'sharp'
import { fetchBuffer, fetchWithRetry } from './notion/fetch'
import {
  applyApiTweets,
  X_ACCOUNT,
  type ApiMedia,
  type ApiTweet,
  type XData,
} from './x'

export const X_TWEETS_URL = `https://api.x.com/2/users/${X_ACCOUNT.id}/tweets`

const IMAGE_WIDTH = 1080

interface SyncOptions {
  // An OAuth 2.0 user access token with tweet.read and users.read.
  token: string
  // What src/data/x.json holds now.
  data: XData
  // Folder the site serves statically; photos go in its x-files subfolder.
  publicDir: string
  tweetsUrl?: string
  retry?: Parameters<typeof fetchWithRetry>[1]
}

interface ApiPage {
  data?: ApiTweet[]
  includes?: { media?: ApiMedia[] }
  meta?: { next_token?: string }
  errors?: unknown
}

// Reads every tweet newer than `sinceId`. X charges for each one returned, so
// this is the only request the sync makes, and it never asks for older ones.
async function fetchNewTweets(options: SyncOptions) {
  const tweets: ApiTweet[] = []
  const media: ApiMedia[] = []
  let nextToken: string | undefined
  do {
    const url = new URL(options.tweetsUrl ?? X_TWEETS_URL)
    url.searchParams.set('since_id', options.data.newestId)
    url.searchParams.set('max_results', '100')
    // Replies stay in: a reply to one's own post is a thread continuation.
    url.searchParams.set('exclude', 'retweets')
    url.searchParams.set(
      'tweet.fields',
      'created_at,conversation_id,in_reply_to_user_id,referenced_tweets,entities,note_tweet,attachments'
    )
    url.searchParams.set('expansions', 'attachments.media_keys')
    url.searchParams.set('media.fields', 'type,url')
    if (nextToken) url.searchParams.set('pagination_token', nextToken)

    const response = await fetchWithRetry(url.toString(), {
      ...options.retry,
      headers: { Authorization: `Bearer ${options.token}` },
    })
    const page: ApiPage = await response.json()
    // With nothing new the API sends only `meta`. Anything else without
    // `data` is an error X reported with a 200 status.
    if (!page.data && page.errors) {
      throw new Error(
        `X returned errors instead of posts: ${JSON.stringify(page.errors).slice(0, 300)}`
      )
    }
    tweets.push(...(page.data ?? []))
    media.push(...(page.includes?.media ?? []))

    const next = page.meta?.next_token
    if (next && next === nextToken) {
      throw new Error(`X repeated the paging token ${next}`)
    }
    nextToken = next
  } while (nextToken)
  return { tweets, media }
}

// Fetches the account's new tweets and returns x.json's new contents, after
// copying each new photo into the site. A photo that cannot be saved fails
// the sync: nothing is written, so the next run reads the same tweets again
// instead of leaving a post without its picture for good.
export async function syncXPosts(options: SyncOptions): Promise<XData> {
  const { tweets, media } = await fetchNewTweets(options)
  const { data, photos } = applyApiTweets(options.data, tweets, media)

  for (const photo of photos) {
    const filePath = path.join(options.publicDir, photo.sitePath)
    const original = await fetchBuffer(photo.url, options.retry)
    const webp = await sharp(original)
      .rotate()
      .resize({ width: IMAGE_WIDTH, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer()
    await fs.mkdir(path.dirname(filePath), { recursive: true })
    await fs.writeFile(filePath, webp)
  }
  return data
}
