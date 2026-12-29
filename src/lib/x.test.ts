import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseArchiveAccount, parseArchivePosts } from './x'

const account = { id: '808', username: 'michaelfromyeg' }

// One tweet in the shape the archive's tweets.js holds.
function aTweet(overrides: Record<string, unknown>) {
  return {
    tweet: {
      id_str: '100',
      created_at: 'Sat Jun 01 18:20:41 +0000 2024',
      full_text: 'A post',
      entities: { urls: [] },
      ...overrides,
    },
  }
}

function tweetsJs(tweets: unknown[]): string {
  return `window.YTD.tweets.part0 = ${JSON.stringify(tweets)}`
}

test('the account id and username are read from account.js', () => {
  const accountJs = `window.YTD.account.part0 = [
    { "account": { "username": "michaelfromyeg", "accountId": "808474578582388736" } }
  ]`

  assert.deepEqual(parseArchiveAccount(accountJs), {
    id: '808474578582388736',
    username: 'michaelfromyeg',
  })
})

test('a post is returned with its link, text and publish date', () => {
  const posts = parseArchivePosts(
    tweetsJs([
      aTweet({
        id_str: '1796970138891407507',
        created_at: 'Sat Jun 01 18:20:41 +0000 2024',
        full_text: 'Projecting About Project Management',
      }),
    ]),
    account
  )

  assert.deepEqual(posts, [
    {
      id: '1796970138891407507',
      url: 'https://x.com/michaelfromyeg/status/1796970138891407507',
      text: 'Projecting About Project Management',
      publishedDate: '2024-06-01T18:20:41.000Z',
      photoFiles: [],
    },
  ])
})

test('a shortened link is written out in full', () => {
  const posts = parseArchivePosts(
    tweetsJs([
      aTweet({
        full_text: 'https://t.co/c2sjKp2JFw\n\nweek 2',
        entities: {
          urls: [
            {
              url: 'https://t.co/c2sjKp2JFw',
              expanded_url: 'http://summerofshipping.com',
            },
          ],
        },
      }),
    ]),
    account
  )

  assert.equal(posts[0].text, 'http://summerofshipping.com\n\nweek 2')
})

test("a photo's link is dropped from the text and its archive file is listed", () => {
  const posts = parseArchivePosts(
    tweetsJs([
      aTweet({
        id_str: '1796970138891407507',
        full_text: 'week 2 https://t.co/u0DpPCnj6X',
        extended_entities: {
          media: [
            {
              url: 'https://t.co/u0DpPCnj6X',
              type: 'photo',
              media_url_https:
                'https://pbs.twimg.com/media/GPAev92bYAAMalO.jpg',
            },
          ],
        },
      }),
    ]),
    account
  )

  assert.deepEqual(
    [posts[0].text, posts[0].photoFiles],
    ['week 2', ['1796970138891407507-GPAev92bYAAMalO.jpg']]
  )
})

test('a video or GIF is not listed as a photo', () => {
  const posts = parseArchivePosts(
    tweetsJs([
      aTweet({
        full_text: 'Bang https://t.co/LOyuGljIw7',
        extended_entities: {
          media: [
            {
              url: 'https://t.co/LOyuGljIw7',
              type: 'animated_gif',
              media_url_https:
                'https://pbs.twimg.com/tweet_video_thumb/HZrSrwFbYAAPKKC.jpg',
            },
          ],
        },
      }),
    ]),
    account
  )

  assert.deepEqual([posts[0].text, posts[0].photoFiles], ['Bang', []])
})

test('escaped &, < and > are turned back into the characters', () => {
  const posts = parseArchivePosts(
    tweetsJs([aTweet({ full_text: 'R&amp;D: a &lt; b &gt; c' })]),
    account
  )

  assert.equal(posts[0].text, 'R&D: a < b > c')
})

test('an email address in a post is masked, and a mention is kept', () => {
  const posts = parseArchivePosts(
    tweetsJs([
      aTweet({
        full_text: 'forward email to someone+ai@example.com -> @NotionHQ task',
      }),
    ]),
    account
  )

  assert.equal(
    posts[0].text,
    'forward email to [email address] -> @NotionHQ task'
  )
})

test('an email address inside a link is left alone, so the link still works', () => {
  const posts = parseArchivePosts(
    tweetsJs([
      aTweet({
        full_text: 'Sign up https://t.co/abc',
        entities: {
          urls: [
            {
              url: 'https://t.co/abc',
              expanded_url: 'https://example.com/invite?email=a@b.co',
            },
          ],
        },
      }),
    ]),
    account
  )

  assert.equal(posts[0].text, 'Sign up https://example.com/invite?email=a@b.co')
})

test('a package version is not mistaken for an email address', () => {
  const posts = parseArchivePosts(
    tweetsJs([aTweet({ full_text: 'Need to install vercel@39.1.0' })]),
    account
  )

  assert.equal(posts[0].text, 'Need to install vercel@39.1.0')
})

test('a retweet is left out', () => {
  const posts = parseArchivePosts(
    tweetsJs([aTweet({ full_text: 'RT @someone: Their post' })]),
    account
  )

  assert.deepEqual(posts, [])
})

test('a reply to someone else is left out', () => {
  const posts = parseArchivePosts(
    tweetsJs([
      aTweet({
        full_text: '@someone Love to see it',
        in_reply_to_status_id_str: '50',
        in_reply_to_user_id_str: '73253803',
      }),
    ]),
    account
  )

  assert.deepEqual(posts, [])
})

test('a thread is one post: its parts in order, under the first part', () => {
  const posts = parseArchivePosts(
    tweetsJs([
      aTweet({
        id_str: '102',
        full_text: 'Third',
        in_reply_to_status_id_str: '101',
        in_reply_to_user_id_str: '808',
      }),
      aTweet({ id_str: '100', full_text: 'First' }),
      aTweet({
        id_str: '101',
        full_text: 'Second',
        in_reply_to_status_id_str: '100',
        in_reply_to_user_id_str: '808',
      }),
    ]),
    account
  )

  assert.deepEqual(
    posts.map((post) => [post.id, post.text]),
    [['100', 'First\n\nSecond\n\nThird']]
  )
})

test('a thread under a reply to someone else is left out', () => {
  const posts = parseArchivePosts(
    tweetsJs([
      aTweet({
        id_str: '100',
        full_text: '@someone Agreed',
        in_reply_to_status_id_str: '50',
        in_reply_to_user_id_str: '73253803',
      }),
      aTweet({
        id_str: '101',
        full_text: 'And another thing',
        in_reply_to_status_id_str: '100',
        in_reply_to_user_id_str: '808',
      }),
    ]),
    account
  )

  assert.deepEqual(posts, [])
})

test('a self-reply whose parent was deleted stands on its own', () => {
  const posts = parseArchivePosts(
    tweetsJs([
      aTweet({
        id_str: '101',
        full_text: 'The follow-up',
        in_reply_to_status_id_str: '100',
        in_reply_to_user_id_str: '808',
      }),
    ]),
    account
  )

  assert.deepEqual(
    posts.map((post) => [post.id, post.text]),
    [['101', 'The follow-up']]
  )
})

test('posts are returned newest first', () => {
  const posts = parseArchivePosts(
    tweetsJs([
      aTweet({ id_str: '1', created_at: 'Mon Jan 01 00:00:00 +0000 2018' }),
      aTweet({ id_str: '2', created_at: 'Wed Dec 16 17:12:56 +0000 2026' }),
    ]),
    account
  )

  assert.deepEqual(
    posts.map((post) => post.id),
    ['2', '1']
  )
})

test('a file that is not an archive file is rejected', () => {
  assert.throws(() => parseArchivePosts('<html>Not found</html>', account), {
    message: 'tweets.js is not an X archive file',
  })
})
