// Posts from x.com. The history comes from an account archive (Settings ->
// Your account -> Download an archive of your data), the only free way to get
// it. Posts since then come from the X API, which charges per post read, so
// each one is read once and kept in src/data/x.json.

// x.com/michaelfromyeg. Not a secret: it only identifies the account.
export const X_ACCOUNT = {
  id: '808474578582388736',
  username: 'michaelfromyeg',
}

// What src/data/x.json holds.
export interface XData {
  // Id of the newest tweet already read, whether or not it became a post
  // (replies to other people do not). The API is asked only for newer ones.
  newestId: string
  posts: XPost[]
}

export interface XPost {
  id: string
  url: string
  // Plain text with links written out in full. A thread is one post: its
  // parts are joined with blank lines.
  text: string
  publishedDate: string
  // Site paths of the post's photos, in order.
  images: string[]
}

// A post as the archive describes it, before its photos are copied into the
// site: `photoFiles` are file names inside the archive's tweets_media folder.
export interface ArchivePost {
  id: string
  url: string
  text: string
  publishedDate: string
  photoFiles: string[]
}

interface ArchiveTweet {
  id_str: string
  created_at: string
  full_text: string
  in_reply_to_status_id_str?: string
  in_reply_to_user_id_str?: string
  entities?: { urls?: Array<{ url: string; expanded_url: string }> }
  extended_entities?: {
    media?: Array<{ url: string; type: string; media_url_https: string }>
  }
}

export interface ArchiveAccount {
  id: string
  username: string
}

// Archive files are JavaScript: `window.YTD.tweets.part0 = [ ... ]`.
function archiveJson(source: string, fileName: string): unknown[] {
  const start = source.indexOf('[')
  if (start === -1) throw new Error(`${fileName} is not an X archive file`)
  const parsed: unknown = JSON.parse(source.slice(start))
  if (!Array.isArray(parsed)) {
    throw new Error(`${fileName} is not an X archive file`)
  }
  return parsed
}

export function parseArchiveAccount(accountJs: string): ArchiveAccount {
  const [entry] = archiveJson(accountJs, 'account.js') as Array<{
    account?: { accountId?: string; username?: string }
  }>
  const account = entry?.account
  if (!account?.accountId || !account.username) {
    throw new Error('account.js has no account id or username')
  }
  return { id: account.accountId, username: account.username }
}

interface ShortLink {
  url: string
  expanded_url: string
}

// X shortens every link to t.co and HTML-escapes &, < and >, in the archive
// and in the API alike. `mediaLinks` are the t.co links that stand for a
// photo or video: they point back at the post, so they are dropped.
function readableText(
  rawText: string,
  links: ShortLink[],
  mediaLinks: string[]
): string {
  // The posts land in a public repo and feed, where address harvesters read
  // them far more than they read x.com, so a written-out email address is
  // masked. This runs while links are still t.co, so one inside a link's
  // real address cannot be touched. Ending in letters keeps package versions
  // like vercel@39.1.0 as written.
  let text = rawText.replace(
    /[\w.+-]+@[\w-]+(\.[\w-]+)*\.[a-z]{2,}\b/gi,
    '[email address]'
  )
  for (const mediaLink of mediaLinks) {
    // The space before it goes too, or one is left doubled mid-sentence.
    text = text.replaceAll(` ${mediaLink}`, '').replaceAll(mediaLink, '')
  }
  for (const link of links) {
    text = text.replaceAll(link.url, link.expanded_url)
  }
  return text
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')
    .trim()
}

function archiveText(tweet: ArchiveTweet): string {
  return readableText(
    tweet.full_text,
    tweet.entities?.urls ?? [],
    (tweet.extended_entities?.media ?? []).map((media) => media.url)
  )
}

function photoFiles(tweet: ArchiveTweet): string[] {
  return (tweet.extended_entities?.media ?? [])
    .filter((media) => media.type === 'photo')
    .map((media) => {
      const name = media.media_url_https.split('/').pop()
      return `${tweet.id_str}-${name}`
    })
}

// Tweet ids grow with time and are too large for a number.
function oldestFirst(a: ArchiveTweet, b: ArchiveTweet): number {
  const [idA, idB] = [BigInt(a.id_str), BigInt(b.id_str)]
  return idA < idB ? -1 : idA > idB ? 1 : 0
}

// Returns the account's own posts, newest first. Retweets and replies to
// other people are left out, and so is a thread that hangs off one of those
// replies. A thread is merged into its first post.
export function parseArchivePosts(
  tweetsJs: string,
  account: ArchiveAccount
): ArchivePost[] {
  const tweets = (
    archiveJson(tweetsJs, 'tweets.js') as Array<{ tweet?: ArchiveTweet }>
  ).map((entry) => {
    const tweet = entry.tweet
    if (!tweet?.id_str || !tweet.created_at || tweet.full_text === undefined) {
      throw new Error(
        `tweets.js has a post without an id, date or text: ${JSON.stringify(entry).slice(0, 200)}`
      )
    }
    return tweet
  })
  const byId = new Map(tweets.map((tweet) => [tweet.id_str, tweet]))

  // The first post of the thread a tweet belongs to, or undefined when the
  // thread starts somewhere that is not one of the account's own posts.
  function threadStart(tweet: ArchiveTweet): ArchiveTweet | undefined {
    if (tweet.full_text.startsWith('RT @')) return undefined
    if (!tweet.in_reply_to_user_id_str) return tweet
    if (tweet.in_reply_to_user_id_str !== account.id) return undefined
    const parent = byId.get(tweet.in_reply_to_status_id_str ?? '')
    // A self-reply whose parent was deleted stands on its own.
    return parent ? threadStart(parent) : tweet
  }

  const threads = new Map<string, ArchiveTweet[]>()
  for (const tweet of tweets) {
    const start = threadStart(tweet)
    if (!start) continue
    threads.set(start.id_str, [...(threads.get(start.id_str) ?? []), tweet])
  }

  return [...threads.entries()]
    .map(([startId, parts]) => {
      const ordered = parts.toSorted(oldestFirst)
      const publishedDate = new Date(ordered[0].created_at)
      if (Number.isNaN(publishedDate.getTime())) {
        throw new Error(`Post ${startId} has an unreadable date`)
      }
      return {
        id: startId,
        url: `https://x.com/${account.username}/status/${startId}`,
        text: ordered.map(archiveText).filter(Boolean).join('\n\n'),
        publishedDate: publishedDate.toISOString(),
        photoFiles: ordered.flatMap(photoFiles),
      }
    })
    .toSorted((a, b) => b.publishedDate.localeCompare(a.publishedDate))
}

// The id of the newest tweet in an archive, of any kind.
export function archiveNewestId(tweetsJs: string): string {
  const ids = (
    archiveJson(tweetsJs, 'tweets.js') as Array<{ tweet?: ArchiveTweet }>
  ).map((entry) => BigInt(entry.tweet?.id_str ?? '0'))
  return ids
    .reduce((newest, id) => (id > newest ? id : newest), BigInt(0))
    .toString()
}

// A tweet as the API's user timeline returns it.
export interface ApiTweet {
  id: string
  text: string
  created_at: string
  conversation_id?: string
  in_reply_to_user_id?: string
  referenced_tweets?: Array<{ type: string; id: string }>
  entities?: { urls?: ApiLink[] }
  // Present on posts longer than 280 characters, whose `text` is cut short.
  note_tweet?: { text: string; entities?: { urls?: ApiLink[] } }
  attachments?: { media_keys?: string[] }
}

interface ApiLink extends ShortLink {
  // Set when the link stands for a photo or video on the post.
  media_key?: string
}

export interface ApiMedia {
  media_key: string
  type: string
  // Only photos have one.
  url?: string
}

// A photo the sync still has to copy into the site.
export interface PhotoToSave {
  sitePath: string
  url: string
}

function apiText(tweet: ApiTweet): string {
  const links = [
    ...(tweet.entities?.urls ?? []),
    ...(tweet.note_tweet?.entities?.urls ?? []),
  ]
  return readableText(
    tweet.note_tweet?.text ?? tweet.text,
    links.filter((link) => !link.media_key),
    links.filter((link) => link.media_key).map((link) => link.url)
  )
}

// Adds tweets from the API to what x.json already holds, by the same rules
// as the archive: retweets and replies to other people are left out, and a
// reply to one of the account's own posts is appended to that post. Tweets at
// or below `newestId` are ignored, so applying a page twice changes nothing.
// Photos are named as the archive import names them.
export function applyApiTweets(
  data: XData,
  tweets: ApiTweet[],
  media: ApiMedia[]
): { data: XData; photos: PhotoToSave[] } {
  const mediaByKey = new Map(media.map((item) => [item.media_key, item]))
  const posts = new Map(data.posts.map((post) => [post.id, { ...post }]))
  const photos: PhotoToSave[] = []
  let newestId = BigInt(data.newestId)

  const unread = tweets
    .filter((tweet) => BigInt(tweet.id) > BigInt(data.newestId))
    .toSorted((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1))

  for (const tweet of unread) {
    if (BigInt(tweet.id) > newestId) newestId = BigInt(tweet.id)
    const publishedDate = new Date(tweet.created_at)
    if (Number.isNaN(publishedDate.getTime())) {
      throw new Error(`Post ${tweet.id} has an unreadable date`)
    }
    if (tweet.referenced_tweets?.some((ref) => ref.type === 'retweeted')) {
      continue
    }

    // A new post of its own, or the post whose thread this tweet continues.
    // A self-reply continues a thread only when the thread is one of the
    // account's own posts, not when it sits under someone else's.
    let post: XPost | undefined
    if (!tweet.in_reply_to_user_id) {
      post = {
        id: tweet.id,
        url: `https://x.com/${X_ACCOUNT.username}/status/${tweet.id}`,
        text: '',
        publishedDate: publishedDate.toISOString(),
        images: [],
      }
      posts.set(tweet.id, post)
    } else if (tweet.in_reply_to_user_id === X_ACCOUNT.id) {
      post = posts.get(tweet.conversation_id ?? '')
    }
    if (!post) continue

    const tweetPhotos = (tweet.attachments?.media_keys ?? []).flatMap((key) => {
      const item = mediaByKey.get(key)
      if (item?.type !== 'photo' || !item.url) return []
      const name = item.url.split('/').pop()?.split('.')[0]
      if (!name) {
        throw new Error(
          `Photo on post ${tweet.id} has no file name: ${item.url}`
        )
      }
      return [{ sitePath: `/x-files/${tweet.id}-${name}.webp`, url: item.url }]
    })
    photos.push(...tweetPhotos)
    post.text = [post.text, apiText(tweet)].filter(Boolean).join('\n\n')
    post.images = [
      ...post.images,
      ...tweetPhotos.map((photo) => photo.sitePath),
    ]
  }

  return {
    data: {
      newestId: newestId.toString(),
      posts: [...posts.values()].toSorted((a, b) =>
        b.publishedDate.localeCompare(a.publishedDate)
      ),
    },
    photos,
  }
}
