// Posts from x.com, read from an account archive (Settings -> Your account ->
// Download an archive of your data). The archive is the only free way to get
// an account's full history.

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

// The archive shortens every link to t.co and HTML-escapes &, < and >.
function readableText(tweet: ArchiveTweet): string {
  // The posts land in a public repo and feed, where address harvesters read
  // them far more than they read x.com, so a written-out email address is
  // masked. This runs while links are still t.co, so one inside a link's
  // real address cannot be touched. Ending in letters keeps package versions
  // like vercel@39.1.0 as written.
  let text = tweet.full_text.replace(
    /[\w.+-]+@[\w-]+(\.[\w-]+)*\.[a-z]{2,}\b/gi,
    '[email address]'
  )
  for (const link of tweet.entities?.urls ?? []) {
    text = text.replaceAll(link.url, link.expanded_url)
  }
  // A photo or video is also a t.co link in the text, pointing at the post.
  for (const media of tweet.extended_entities?.media ?? []) {
    text = text.replaceAll(media.url, '')
  }
  return text
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')
    .trim()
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
        text: ordered.map(readableText).filter(Boolean).join('\n\n'),
        publishedDate: publishedDate.toISOString(),
        photoFiles: ordered.flatMap(photoFiles),
      }
    })
    .toSorted((a, b) => b.publishedDate.localeCompare(a.publishedDate))
}
