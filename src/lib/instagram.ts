import fs from 'fs/promises'
import path from 'path'
import sharp from 'sharp'
import {
  FetchError,
  fetchBuffer,
  fetchWithRetry,
  isPassingFailure,
  lastStatus,
} from './notion/fetch'

// instagram.com/michaelfromyeg. Not a secret: it only identifies the account.
const ACCOUNT_ID = '17841401711354594'
export const INSTAGRAM_MEDIA_URL = `https://graph.facebook.com/v26.0/${ACCOUNT_ID}/media`

const IMAGE_FOLDER = 'instagram-files'
const IMAGE_WIDTH = 1080

export interface InstagramPost {
  id: string
  url: string
  caption: string
  publishedDate: string
  // Site-relative path of the post's cover image, or null if Instagram gave
  // no image or it could not be downloaded this time.
  image: string | null
}

export type InstagramSyncResult =
  | { status: 'ok'; posts: InstagramPost[] }
  | { status: 'unavailable'; reason: string }

interface SyncOptions {
  token: string
  // Folder the site serves statically; cover images go in a subfolder of it.
  publicDir: string
  mediaUrl?: string
  retry?: Parameters<typeof fetchWithRetry>[1]
}

interface ApiMedia {
  id?: string
  caption?: string
  media_type?: string
  media_url?: string
  thumbnail_url?: string
  permalink?: string
  timestamp?: string
}

interface ApiPage {
  data?: ApiMedia[]
  paging?: { cursors?: { after?: string }; next?: string }
}

type RemotePost = Omit<InstagramPost, 'image'> & { coverUrl: string | null }

function toRemotePost(media: ApiMedia): RemotePost {
  const published = new Date(media.timestamp ?? '')
  if (
    typeof media.id !== 'string' ||
    typeof media.permalink !== 'string' ||
    Number.isNaN(published.getTime())
  ) {
    throw new Error(
      `Instagram post is missing its id, permalink or timestamp: ${JSON.stringify(media)}`
    )
  }
  // A video's media_url is the video file; its still image is thumbnail_url.
  const coverUrl =
    media.media_type === 'VIDEO' ? media.thumbnail_url : media.media_url
  return {
    id: media.id,
    url: media.permalink,
    caption: media.caption ?? '',
    publishedDate: published.toISOString(),
    coverUrl: coverUrl ?? null,
  }
}

// Reads every post, newest first, following the paging cursor to the end.
async function fetchAllPosts(options: SyncOptions): Promise<RemotePost[]> {
  const posts: RemotePost[] = []
  let after: string | undefined
  do {
    const url = new URL(options.mediaUrl ?? INSTAGRAM_MEDIA_URL)
    url.searchParams.set(
      'fields',
      'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp'
    )
    url.searchParams.set('limit', '100')
    if (after) url.searchParams.set('after', after)

    const response = await fetchWithRetry(url.toString(), {
      ...options.retry,
      headers: { Authorization: `Bearer ${options.token}` },
    })
    const page: ApiPage = await response.json()
    if (!Array.isArray(page.data)) {
      throw new Error('Instagram response has no list of posts')
    }
    posts.push(...page.data.map(toRemotePost))
    // Instagram includes `next` only when there is another page.
    const next = page.paging?.next ? page.paging.cursors?.after : undefined
    // A repeated cursor would fetch the same page forever.
    if (next && next === after) {
      throw new Error(`Instagram repeated the paging cursor ${next}`)
    }
    after = next
  } while (after)
  return posts
}

// Instagram's image URLs are signed and stop working, so each cover is copied
// into the site. A file already on disk is reused: a post's image never
// changes, and the committed ones make up the backfill.
async function saveCover(
  post: RemotePost,
  options: SyncOptions
): Promise<string | null> {
  if (!post.coverUrl) return null
  const sitePath = `/${IMAGE_FOLDER}/${post.id}.webp`
  const filePath = path.join(options.publicDir, IMAGE_FOLDER, `${post.id}.webp`)
  try {
    await fs.access(filePath)
    return sitePath
  } catch {
    // Not downloaded yet.
  }
  try {
    const original = await fetchBuffer(post.coverUrl, options.retry)
    const webp = await sharp(original)
      .rotate()
      .resize({ width: IMAGE_WIDTH, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer()
    await fs.mkdir(path.dirname(filePath), { recursive: true })
    await fs.writeFile(filePath, webp)
    return sitePath
  } catch (error) {
    // The post is still worth listing without its picture, and the next
    // build tries the download again because no file was written.
    console.warn(
      `WARNING: could not save the cover image of Instagram post ${post.url}.`,
      error instanceof Error ? error.message : error
    )
    return null
  }
}

// Fetches every post and makes sure each has its cover image under publicDir.
// "unavailable" means Instagram could not be reached or kept answering with a
// server error or rate limit, which a later build can ride out. A rejected
// token or a response that no longer parses throws instead.
export async function syncInstagramPosts(
  options: SyncOptions
): Promise<InstagramSyncResult> {
  let remotePosts: RemotePost[]
  try {
    remotePosts = await fetchAllPosts(options)
  } catch (error) {
    if (isPassingFailure(error)) {
      return { status: 'unavailable', reason: error.message }
    }
    if (error instanceof FetchError) {
      throw new Error(
        `Instagram refused the request (HTTP ${lastStatus(error)}). INSTAGRAM_ACCESS_TOKEN may have been revoked or lost its instagram_basic permission.`,
        { cause: error }
      )
    }
    throw error
  }

  // The API can answer a token that lacks permission with an empty list
  // instead of an error, and that would drop every post from the feed.
  if (remotePosts.length === 0) {
    throw new Error(
      'Instagram returned no posts. INSTAGRAM_ACCESS_TOKEN may have lost its instagram_basic permission.'
    )
  }

  const posts: InstagramPost[] = []
  for (const remote of remotePosts) {
    posts.push({
      id: remote.id,
      url: remote.url,
      caption: remote.caption,
      publishedDate: remote.publishedDate,
      image: await saveCover(remote, options),
    })
  }
  return { status: 'ok', posts }
}
