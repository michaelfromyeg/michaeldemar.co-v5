import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  applyApiTweets,
  archiveNewestId,
  parseArchiveAccount,
  parseArchivePosts,
  type ApiTweet,
  type XPost,
} from './x'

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

test("an archive's newest tweet is found by id, whatever kind of tweet it is", () => {
  const newest = archiveNewestId(
    tweetsJs([
      aTweet({ id_str: '999074149195644928' }),
      aTweet({ id_str: '2137598817671487608', full_text: 'RT @someone: Hi' }),
      aTweet({ id_str: '2136520054871298415' }),
    ])
  )

  assert.equal(newest, '2137598817671487608')
})

// One tweet in the shape the API's user timeline returns.
function anApiTweet(overrides: Partial<ApiTweet>): ApiTweet {
  return {
    id: '200',
    text: 'A post',
    created_at: '2026-12-29T19:09:54.000Z',
    ...overrides,
  }
}

function aStoredPost(overrides: Partial<XPost>): XPost {
  return {
    id: '100',
    url: 'https://x.com/michaelfromyeg/status/100',
    text: 'An older post',
    publishedDate: '2026-12-25T17:50:50.000Z',
    images: [],
    ...overrides,
  }
}

test('a new post from the API is added, newest first', () => {
  const { data } = applyApiTweets(
    { newestId: '100', posts: [aStoredPost({ id: '100' })] },
    [
      anApiTweet({
        id: '2137989504858509396',
        text: 'Hello from the API',
        created_at: '2026-12-29T19:09:54.000Z',
      }),
    ],
    []
  )

  assert.deepEqual(data.posts[0], {
    id: '2137989504858509396',
    url: 'https://x.com/michaelfromyeg/status/2137989504858509396',
    text: 'Hello from the API',
    publishedDate: '2026-12-29T19:09:54.000Z',
    images: [],
  })
})

test('the newest tweet read is remembered even when it is not kept', () => {
  const { data } = applyApiTweets(
    { newestId: '100', posts: [] },
    [
      anApiTweet({
        id: '300',
        text: '@adamwathan so nice for this',
        in_reply_to_user_id: '716933677',
      }),
    ],
    []
  )

  assert.deepEqual(data, { newestId: '300', posts: [] })
})

test('a reply to one of my own posts is appended to that post', () => {
  const { data } = applyApiTweets(
    {
      newestId: '100',
      posts: [aStoredPost({ id: '100', text: 'First' })],
    },
    [
      anApiTweet({
        id: '201',
        text: 'Second',
        conversation_id: '100',
        in_reply_to_user_id: '808474578582388736',
      }),
    ],
    []
  )

  assert.deepEqual(
    data.posts.map((post) => [post.id, post.text]),
    [['100', 'First\n\nSecond']]
  )
})

test('a thread posted in one go becomes one post', () => {
  const { data } = applyApiTweets(
    { newestId: '100', posts: [] },
    [
      anApiTweet({
        id: '202',
        text: 'Second',
        conversation_id: '201',
        in_reply_to_user_id: '808474578582388736',
      }),
      anApiTweet({ id: '201', text: 'First', conversation_id: '201' }),
    ],
    []
  )

  assert.deepEqual(
    data.posts.map((post) => [post.id, post.text]),
    [['201', 'First\n\nSecond']]
  )
})

test("a reply to myself under someone else's post is left out", () => {
  const { data } = applyApiTweets(
    { newestId: '100', posts: [aStoredPost({ id: '100', text: 'Mine' })] },
    [
      anApiTweet({
        id: '201',
        text: '@jdan truly amazing stuff',
        conversation_id: '2137258020879176142',
        in_reply_to_user_id: '808474578582388736',
      }),
    ],
    []
  )

  assert.deepEqual(
    data.posts.map((post) => [post.id, post.text]),
    [['100', 'Mine']]
  )
})

test('a retweet from the API is left out', () => {
  const { data } = applyApiTweets(
    { newestId: '100', posts: [] },
    [
      anApiTweet({
        id: '201',
        text: 'RT @someone: Their post',
        referenced_tweets: [{ type: 'retweeted', id: '150' }],
      }),
    ],
    []
  )

  assert.deepEqual(data.posts, [])
})

test('a tweet already read is ignored, so a thread part is not appended twice', () => {
  const { data } = applyApiTweets(
    {
      newestId: '201',
      posts: [aStoredPost({ id: '100', text: 'First\n\nSecond' })],
    },
    [
      anApiTweet({
        id: '201',
        text: 'Second',
        conversation_id: '100',
        in_reply_to_user_id: '808474578582388736',
      }),
    ],
    []
  )

  assert.deepEqual(data, {
    newestId: '201',
    posts: [aStoredPost({ id: '100', text: 'First\n\nSecond' })],
  })
})

test("a photo's link is dropped, and the photo is listed to be saved under the archive's naming", () => {
  const { data, photos } = applyApiTweets(
    { newestId: '100', posts: [] },
    [
      anApiTweet({
        id: '2118795230736785429',
        text: 'last day https://t.co/photo1',
        entities: {
          urls: [
            {
              url: 'https://t.co/photo1',
              expanded_url:
                'https://x.com/michaelfromyeg/status/2118795230736785429/photo/1',
              media_key: '3_1',
            },
          ],
        },
        attachments: { media_keys: ['3_1'] },
      }),
    ],
    [
      {
        media_key: '3_1',
        type: 'photo',
        url: 'https://pbs.twimg.com/media/HWd4BTVa8AAdagK.jpg',
      },
    ]
  )

  assert.deepEqual(
    [data.posts[0].text, data.posts[0].images, photos],
    [
      'last day',
      ['/x-files/2118795230736785429-HWd4BTVa8AAdagK.webp'],
      [
        {
          sitePath: '/x-files/2118795230736785429-HWd4BTVa8AAdagK.webp',
          url: 'https://pbs.twimg.com/media/HWd4BTVa8AAdagK.jpg',
        },
      ],
    ]
  )
})

test("a photo's link in the middle of the text leaves no doubled space", () => {
  const { data } = applyApiTweets(
    { newestId: '100', posts: [] },
    [
      anApiTweet({
        id: '201',
        text: 'Ripe for innovation https://t.co/photo1 https://t.co/quote1',
        entities: {
          urls: [
            {
              url: 'https://t.co/photo1',
              expanded_url: 'https://x.com/michaelfromyeg/status/201/photo/1',
              media_key: '3_1',
            },
            {
              url: 'https://t.co/quote1',
              expanded_url: 'https://x.com/CityofCleveland/status/150',
            },
          ],
        },
      }),
    ],
    []
  )

  assert.equal(
    data.posts[0].text,
    'Ripe for innovation https://x.com/CityofCleveland/status/150'
  )
})

test('a photo on a reply to someone else is not saved', () => {
  const { photos } = applyApiTweets(
    { newestId: '100', posts: [] },
    [
      anApiTweet({
        id: '201',
        text: '@someone look',
        in_reply_to_user_id: '716933677',
        attachments: { media_keys: ['3_1'] },
      }),
    ],
    [
      {
        media_key: '3_1',
        type: 'photo',
        url: 'https://pbs.twimg.com/media/Abc.jpg',
      },
    ]
  )

  assert.deepEqual(photos, [])
})

test('a video from the API is not listed as a photo', () => {
  const { data, photos } = applyApiTweets(
    { newestId: '100', posts: [] },
    [anApiTweet({ id: '201', attachments: { media_keys: ['7_1'] } })],
    [{ media_key: '7_1', type: 'video' }]
  )

  assert.deepEqual([data.posts[0].images, photos], [[], []])
})

test('a long post uses its full text, not the shortened one', () => {
  const { data } = applyApiTweets(
    { newestId: '100', posts: [] },
    [
      anApiTweet({
        id: '201',
        text: 'misc life stuff i have been using…',
        note_tweet: {
          text: 'misc life stuff i have been using personal agents for lately, at https://t.co/abc',
          entities: {
            urls: [
              {
                url: 'https://t.co/abc',
                expanded_url: 'https://michaeldemar.co',
              },
            ],
          },
        },
      }),
    ],
    []
  )

  assert.equal(
    data.posts[0].text,
    'misc life stuff i have been using personal agents for lately, at https://michaeldemar.co'
  )
})

test('an email address in a post from the API is masked', () => {
  const { data } = applyApiTweets(
    { newestId: '100', posts: [] },
    [anApiTweet({ id: '201', text: 'write to someone@example.com' })],
    []
  )

  assert.equal(data.posts[0].text, 'write to [email address]')
})
