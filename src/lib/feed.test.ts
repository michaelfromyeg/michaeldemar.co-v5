import { test } from 'node:test'
import assert from 'node:assert/strict'
import { XMLParser } from 'fast-xml-parser'
import { buildBlogFeed, buildEverythingFeed } from './feed'

interface RssItem {
  title: string
  description: string
  link: string
  pubDate: string
  category: string
  'content:encoded': string
  enclosure?: { '@_url': string; '@_type': string }
}

// Parses the RSS a reader would receive, so tests assert on the real output.
function rssItems(xml: string): RssItem[] {
  const parser = new XMLParser({
    ignoreAttributes: false,
    isArray: (name) => name === 'item',
  })
  return parser.parse(xml).rss.channel.item ?? []
}

function aPost(overrides: Partial<Parameters<typeof buildBlogFeed>[0][0]>) {
  return {
    slug: 'a-post',
    title: 'A post',
    description: 'About a post',
    status: 'Published',
    publishedDate: '2026-01-01T12:00:00.000Z',
    content: 'Post body',
    ...overrides,
  }
}

function aProject(
  overrides: Partial<Parameters<typeof buildEverythingFeed>[0]['projects'][0]>
) {
  return {
    slug: 'a-project',
    title: 'A project',
    description: 'About a project',
    publishedDate: '2026-01-01',
    content: 'Project body',
    images: [],
    ...overrides,
  }
}

function anItinerary(
  overrides: Partial<
    Parameters<typeof buildEverythingFeed>[0]['itineraries'][0]
  >
) {
  return {
    slug: 'a-trip',
    title: 'A trip',
    description: 'About a trip',
    endDate: '2026-01-01',
    content: 'Trip body',
    ...overrides,
  }
}

function aVideo(
  overrides: Partial<Parameters<typeof buildEverythingFeed>[0]['videos'][0]>
) {
  return {
    url: 'https://www.youtube.com/watch?v=abc',
    title: 'A video',
    description: 'About a video',
    publishedDate: '2026-01-01T00:00:00+00:00',
    thumbnail: 'https://i4.ytimg.com/vi/abc/hqdefault.jpg',
    ...overrides,
  }
}

test('the blog feed links each post to its page on the site', async () => {
  const feed = await buildBlogFeed([aPost({ slug: 'stoop-coffee' })])

  assert.equal(
    rssItems(feed.rss2())[0].link,
    'https://michaeldemar.co/blog/stoop-coffee'
  )
})

test('the blog feed leaves out drafts', async () => {
  const feed = await buildBlogFeed([
    aPost({ title: 'Finished', status: 'Published' }),
    aPost({ title: 'Unfinished', status: 'Draft' }),
  ])

  assert.deepEqual(
    rssItems(feed.rss2()).map((item) => item.title),
    ['Finished']
  )
})

test('the blog feed lists the newest post first', async () => {
  const feed = await buildBlogFeed([
    aPost({ title: 'Older', publishedDate: '2025-03-01T00:00:00.000Z' }),
    aPost({ title: 'Newest', publishedDate: '2026-03-01T00:00:00.000Z' }),
    aPost({ title: 'Oldest', publishedDate: '2024-03-01T00:00:00.000Z' }),
  ])

  assert.deepEqual(
    rssItems(feed.rss2()).map((item) => item.title),
    ['Newest', 'Older', 'Oldest']
  )
})

test('site-relative images in a post body become absolute URLs', async () => {
  const feed = await buildBlogFeed([
    aPost({ content: '![A stoop](/blog-files/stoop-coffee/stoop.webp)' }),
  ])

  assert.equal(
    rssItems(feed.rss2())[0]['content:encoded'].trim(),
    '<p><img src="https://michaeldemar.co/blog-files/stoop-coffee/stoop.webp" alt="A stoop"></p>'
  )
})

test('site-relative links in a post body become absolute URLs', async () => {
  const feed = await buildBlogFeed([
    aPost({ content: '[My trip](/travel/a-trip)' }),
  ])

  assert.equal(
    rssItems(feed.rss2())[0]['content:encoded'].trim(),
    '<p><a href="https://michaeldemar.co/travel/a-trip">My trip</a></p>'
  )
})

test('links to other sites in a post body are left alone', async () => {
  const feed = await buildBlogFeed([
    aPost({ content: '[Elsewhere](https://example.com/page)' }),
  ])

  assert.equal(
    rssItems(feed.rss2())[0]['content:encoded'].trim(),
    '<p><a href="https://example.com/page">Elsewhere</a></p>'
  )
})

test('a cover image is attached as an absolute enclosure with its media type', async () => {
  const feed = await buildBlogFeed([
    aPost({ coverImage: '/blog-files/a-post/cover.png' }),
  ])

  assert.deepEqual(rssItems(feed.rss2())[0].enclosure, {
    '@_url': 'https://michaeldemar.co/blog-files/a-post/cover.png',
    '@_type': 'image/png',
    '@_length': '0',
  })
})

test('the everything feed merges every source by date, newest first', async () => {
  const feed = await buildEverythingFeed({
    posts: [aPost({ title: 'Post', publishedDate: '2026-02-01T00:00:00Z' })],
    projects: [aProject({ title: 'Project', publishedDate: '2026-03-01' })],
    itineraries: [anItinerary({ title: 'Trip', endDate: '2026-01-01' })],
    instagramPosts: [],
    xPosts: [],
    videos: [],
  })

  assert.deepEqual(
    rssItems(feed.rss2()).map((item) => item.title),
    ['Project', 'Post', 'Trip']
  )
})

test('the everything feed labels each item with the source it came from', async () => {
  const feed = await buildEverythingFeed({
    posts: [aPost({ publishedDate: '2026-03-01T00:00:00Z' })],
    projects: [aProject({ publishedDate: '2026-02-01' })],
    itineraries: [anItinerary({ endDate: '2026-01-01' })],
    instagramPosts: [],
    xPosts: [],
    videos: [],
  })

  assert.deepEqual(
    rssItems(feed.rss2()).map((item) => item.category),
    ['Blog', 'Design', 'Travel']
  )
})

test('a design project links to its page on the site', async () => {
  const feed = await buildEverythingFeed({
    posts: [],
    projects: [aProject({ slug: 'hockey-poster' })],
    itineraries: [],
    instagramPosts: [],
    xPosts: [],
    videos: [],
  })

  assert.equal(
    rssItems(feed.rss2())[0].link,
    'https://michaeldemar.co/design/hockey-poster'
  )
})

test('a design project body ends with its gallery images', async () => {
  const feed = await buildEverythingFeed({
    posts: [],
    projects: [
      aProject({
        content: 'A poster.',
        images: [
          { url: '/design-files/hockey-poster/000.webp', alt: 'The poster' },
        ],
      }),
    ],
    itineraries: [],
    instagramPosts: [],
    xPosts: [],
    videos: [],
  })

  assert.equal(
    rssItems(feed.rss2())[0]['content:encoded'].trim(),
    '<p>A poster.</p>\n' +
      '<p><img src="https://michaeldemar.co/design-files/hockey-poster/000.webp" alt="The poster"></p>'
  )
})

test('a gallery image whose file name has spaces and parentheses still renders', async () => {
  const feed = await buildEverythingFeed({
    posts: [],
    projects: [
      aProject({
        content: '',
        images: [{ url: '/design-files/poster/final (1) copy.webp' }],
      }),
    ],
    itineraries: [],
    instagramPosts: [],
    xPosts: [],
    videos: [],
  })

  assert.equal(
    rssItems(feed.rss2())[0]['content:encoded'].trim(),
    '<p><img src="https://michaeldemar.co/design-files/poster/final%20(1)%20copy.webp" alt=""></p>'
  )
})

test('a gallery caption containing brackets is used whole as the alt text', async () => {
  const feed = await buildEverythingFeed({
    posts: [],
    projects: [
      aProject({
        content: '',
        images: [
          { url: '/design-files/poster/000.webp', caption: 'Poster [v2]' },
        ],
      }),
    ],
    itineraries: [],
    instagramPosts: [],
    xPosts: [],
    videos: [],
  })

  assert.equal(
    rssItems(feed.rss2())[0]['content:encoded'].trim(),
    '<p><img src="https://michaeldemar.co/design-files/poster/000.webp" alt="Poster [v2]"></p>'
  )
})

test('an itinerary with no end date stops the build and names the itinerary', async () => {
  const building = buildEverythingFeed({
    posts: [],
    projects: [],
    itineraries: [anItinerary({ slug: 'undated-trip', endDate: '' })],
    instagramPosts: [],
    xPosts: [],
    videos: [],
  })

  await assert.rejects(building, {
    message:
      'Feed entry has no valid date: https://michaeldemar.co/travel/undated-trip',
  })
})

test('a design project without a publish date is left out', async () => {
  const feed = await buildEverythingFeed({
    posts: [],
    projects: [aProject({ publishedDate: null })],
    itineraries: [],
    instagramPosts: [],
    xPosts: [],
    videos: [],
  })

  assert.deepEqual(rssItems(feed.rss2()), [])
})

test('a video links to YouTube', async () => {
  const feed = await buildEverythingFeed({
    posts: [],
    projects: [],
    itineraries: [],
    instagramPosts: [],
    xPosts: [],
    videos: [aVideo({ url: 'https://www.youtube.com/watch?v=34286WKuvbk' })],
  })

  assert.equal(
    rssItems(feed.rss2())[0].link,
    'https://www.youtube.com/watch?v=34286WKuvbk'
  )
})

test('a video body is its linked thumbnail above its description, line breaks kept', async () => {
  const feed = await buildEverythingFeed({
    posts: [],
    projects: [],
    itineraries: [],
    instagramPosts: [],
    xPosts: [],
    videos: [
      aVideo({
        url: 'https://www.youtube.com/watch?v=34286WKuvbk',
        thumbnail: 'https://i4.ytimg.com/vi/34286WKuvbk/hqdefault.jpg',
        description: 'Graduation speech\nMay 27, 2025',
      }),
    ],
  })

  assert.equal(
    rssItems(feed.rss2())[0]['content:encoded'].trim(),
    '<p><a href="https://www.youtube.com/watch?v=34286WKuvbk"><img src="https://i4.ytimg.com/vi/34286WKuvbk/hqdefault.jpg" alt=""></a></p>\n' +
      '<p>Graduation speech<br>\nMay 27, 2025</p>'
  )
})

test('Markdown-looking characters in a video description are shown as typed', async () => {
  const feed = await buildEverythingFeed({
    posts: [],
    projects: [],
    itineraries: [],
    instagramPosts: [],
    xPosts: [],
    videos: [
      aVideo({
        url: 'https://www.youtube.com/watch?v=abc',
        thumbnail: 'https://i4.ytimg.com/vi/abc/hqdefault.jpg',
        description: '- Intro to snake_case_names\n# *Not* a <b>heading</b>',
      }),
    ],
  })

  assert.equal(
    rssItems(feed.rss2())[0]['content:encoded'].trim(),
    '<p><a href="https://www.youtube.com/watch?v=abc"><img src="https://i4.ytimg.com/vi/abc/hqdefault.jpg" alt=""></a></p>\n' +
      '<p>- Intro to snake_case_names<br>\n# *Not* a &#x3C;b>heading&#x3C;/b></p>'
  )
})

test('a video with no description is summarized by its title', async () => {
  const feed = await buildEverythingFeed({
    posts: [],
    projects: [],
    itineraries: [],
    instagramPosts: [],
    xPosts: [],
    videos: [aVideo({ title: 'Demo day', description: '' })],
  })

  assert.equal(rssItems(feed.rss2())[0].description, 'Demo day')
})

test('a video is dated when it was published and sorts among site content', async () => {
  const feed = await buildEverythingFeed({
    posts: [aPost({ title: 'Post', publishedDate: '2026-03-01T00:00:00Z' })],
    projects: [],
    itineraries: [anItinerary({ title: 'Trip', endDate: '2026-01-01' })],
    instagramPosts: [],
    xPosts: [],
    videos: [
      aVideo({ title: 'Video', publishedDate: '2026-02-01T00:00:00+00:00' }),
    ],
  })

  assert.deepEqual(
    rssItems(feed.rss2()).map((item) => item.title),
    ['Post', 'Video', 'Trip']
  )
})

function anInstagramPost(
  overrides: Partial<
    Parameters<typeof buildEverythingFeed>[0]['instagramPosts'][0]
  >
) {
  return {
    url: 'https://www.instagram.com/p/ABC/',
    caption: 'A caption',
    publishedDate: '2026-01-01T00:00:00.000Z',
    image: '/instagram-files/111.webp',
    ...overrides,
  }
}

test('an Instagram post links to Instagram and is labelled as such', async () => {
  const feed = await buildEverythingFeed({
    posts: [],
    projects: [],
    itineraries: [],
    xPosts: [],
    videos: [],
    instagramPosts: [
      anInstagramPost({ url: 'https://www.instagram.com/p/Dg3xHc0E7HW/' }),
    ],
  })

  const [item] = rssItems(feed.rss2())
  assert.deepEqual(
    { link: item.link, category: item.category },
    { link: 'https://www.instagram.com/p/Dg3xHc0E7HW/', category: 'Instagram' }
  )
})

test('an Instagram post body is its cover, served from this site and linked to the post, above its caption', async () => {
  const feed = await buildEverythingFeed({
    posts: [],
    projects: [],
    itineraries: [],
    xPosts: [],
    videos: [],
    instagramPosts: [
      anInstagramPost({
        url: 'https://www.instagram.com/p/ABC/',
        image: '/instagram-files/111.webp',
        caption: 'Leave the football\n#charmed',
      }),
    ],
  })

  assert.equal(
    rssItems(feed.rss2())[0]['content:encoded'].trim(),
    '<p><a href="https://www.instagram.com/p/ABC/"><img src="https://michaeldemar.co/instagram-files/111.webp" alt=""></a></p>\n' +
      '<p>Leave the football<br>\n#charmed</p>'
  )
})

test('an Instagram post without a saved image is just its caption', async () => {
  const feed = await buildEverythingFeed({
    posts: [],
    projects: [],
    itineraries: [],
    xPosts: [],
    videos: [],
    instagramPosts: [anInstagramPost({ image: null, caption: 'Words only' })],
  })

  assert.equal(
    rssItems(feed.rss2())[0]['content:encoded'].trim(),
    '<p>Words only</p>'
  )
})

test("an Instagram post is titled with its caption's first line", async () => {
  const feed = await buildEverythingFeed({
    posts: [],
    projects: [],
    itineraries: [],
    xPosts: [],
    videos: [],
    instagramPosts: [
      anInstagramPost({ caption: 'Now this is not the end.\nSecond line' }),
    ],
  })

  assert.equal(rssItems(feed.rss2())[0].title, 'Now this is not the end.')
})

test('a long Instagram caption is cut at a word boundary for the title', async () => {
  const feed = await buildEverythingFeed({
    posts: [],
    projects: [],
    itineraries: [],
    xPosts: [],
    videos: [],
    instagramPosts: [
      anInstagramPost({
        caption:
          'For breakfast we will do something cool like have a cigarette and a Tibetan bread. Then we go walk',
      }),
    ],
  })

  assert.equal(
    rssItems(feed.rss2())[0].title,
    'For breakfast we will do something cool like have a cigarette and a Tibetan...'
  )
})

test('a long Instagram caption with no spaces is cut at 80 characters for the title', async () => {
  const feed = await buildEverythingFeed({
    posts: [],
    projects: [],
    itineraries: [],
    xPosts: [],
    videos: [],
    instagramPosts: [
      anInstagramPost({
        caption:
          '#abcdefghi#abcdefghi#abcdefghi#abcdefghi#abcdefghi#abcdefghi#abcdefghi#abcdefghi#abcdefghi',
      }),
    ],
  })

  assert.equal(
    rssItems(feed.rss2())[0].title,
    '#abcdefghi#abcdefghi#abcdefghi#abcdefghi#abcdefghi#abcdefghi#abcdefghi#abcdefghi...'
  )
})

test('an Instagram post with no caption gets a generic title', async () => {
  const feed = await buildEverythingFeed({
    posts: [],
    projects: [],
    itineraries: [],
    xPosts: [],
    videos: [],
    instagramPosts: [anInstagramPost({ caption: '' })],
  })

  assert.equal(rssItems(feed.rss2())[0].title, 'Instagram post')
})

test('a travel itinerary links to its page on the site', async () => {
  const feed = await buildEverythingFeed({
    posts: [],
    projects: [],
    itineraries: [anItinerary({ slug: 'beautiful-british-columbia' })],
    instagramPosts: [],
    xPosts: [],
    videos: [],
  })

  assert.equal(
    rssItems(feed.rss2())[0].link,
    'https://michaeldemar.co/travel/beautiful-british-columbia'
  )
})

test('a travel itinerary is dated the day the trip ended', async () => {
  const feed = await buildEverythingFeed({
    posts: [],
    projects: [],
    itineraries: [anItinerary({ endDate: '2024-09-03' })],
    instagramPosts: [],
    xPosts: [],
    videos: [],
  })

  assert.equal(
    rssItems(feed.rss2())[0].pubDate,
    'Tue, 03 Sep 2024 00:00:00 GMT'
  )
})

function anXPost(
  overrides: Partial<Parameters<typeof buildEverythingFeed>[0]['xPosts'][0]>
) {
  return {
    url: 'https://x.com/michaelfromyeg/status/1',
    text: 'A post',
    publishedDate: '2026-01-01T00:00:00.000Z',
    images: [],
    ...overrides,
  }
}

test('a post on X is in the everything feed, linking to the post', async () => {
  const feed = await buildEverythingFeed({
    posts: [],
    projects: [],
    itineraries: [],
    videos: [],
    instagramPosts: [],
    xPosts: [
      anXPost({ url: 'https://x.com/michaelfromyeg/status/2055647841075' }),
    ],
  })

  assert.equal(
    rssItems(feed.rss2())[0].link,
    'https://x.com/michaelfromyeg/status/2055647841075'
  )
})

test('a post on X is labelled with its source', async () => {
  const feed = await buildEverythingFeed({
    posts: [],
    projects: [],
    itineraries: [],
    videos: [],
    instagramPosts: [],
    xPosts: [anXPost({})],
  })

  assert.equal(rssItems(feed.rss2())[0].category, 'X')
})

test('a post on X is titled with its first line', async () => {
  const feed = await buildEverythingFeed({
    posts: [],
    projects: [],
    itineraries: [],
    videos: [],
    instagramPosts: [],
    xPosts: [anXPost({ text: 'Ripe for innovation\n\nSecond part' })],
  })

  assert.equal(rssItems(feed.rss2())[0].title, 'Ripe for innovation')
})

test('a post on X with no text gets a generic title', async () => {
  const feed = await buildEverythingFeed({
    posts: [],
    projects: [],
    itineraries: [],
    videos: [],
    instagramPosts: [],
    xPosts: [anXPost({ text: '' })],
  })

  assert.equal(rssItems(feed.rss2())[0].title, 'Post on X')
})

test("a post on X's body is its text above its photos, served from this site", async () => {
  const feed = await buildEverythingFeed({
    posts: [],
    projects: [],
    itineraries: [],
    videos: [],
    instagramPosts: [],
    xPosts: [
      anXPost({
        text: 'Two photos *today*',
        images: ['/x-files/1-a.webp', '/x-files/1-b.webp'],
      }),
    ],
  })

  assert.equal(
    rssItems(feed.rss2())[0]['content:encoded'].trim(),
    '<p>Two photos *today*</p>\n' +
      '<p><img src="https://michaeldemar.co/x-files/1-a.webp" alt=""></p>\n' +
      '<p><img src="https://michaeldemar.co/x-files/1-b.webp" alt=""></p>'
  )
})

test('a link in a post on X is clickable, without the full stop after it', async () => {
  const feed = await buildEverythingFeed({
    posts: [],
    projects: [],
    itineraries: [],
    videos: [],
    instagramPosts: [],
    xPosts: [
      anXPost({ text: 'Read https://summerofshipping.com/week_2?a=1&b=2.' }),
    ],
  })

  assert.equal(
    rssItems(feed.rss2())[0]['content:encoded'].trim(),
    '<p>Read <a href="https://summerofshipping.com/week_2?a=1&#x26;b=2">https://summerofshipping.com/week_2?a=1&#x26;b=2</a>.</p>'
  )
})

test('the everything feed keeps only the 100 newest social posts', async () => {
  const xPosts = Array.from({ length: 101 }, (_unused, index) =>
    anXPost({
      url: `https://x.com/michaelfromyeg/status/${index}`,
      publishedDate: new Date(Date.UTC(2026, 0, 1 + index)).toISOString(),
    })
  )

  const feed = await buildEverythingFeed({
    posts: [],
    projects: [],
    itineraries: [],
    videos: [],
    instagramPosts: [],
    xPosts,
  })

  const links = rssItems(feed.rss2()).map((item) => item.link)
  assert.deepEqual(
    [links.length, links[0], links[99]],
    [
      100,
      'https://x.com/michaelfromyeg/status/100',
      'https://x.com/michaelfromyeg/status/1',
    ]
  )
})

test('Instagram posts and posts on X share the limit on social posts', async () => {
  const xPosts = Array.from({ length: 100 }, (_unused, index) =>
    anXPost({
      url: `https://x.com/michaelfromyeg/status/${index}`,
      publishedDate: '2026-06-01T00:00:00.000Z',
    })
  )

  const feed = await buildEverythingFeed({
    posts: [],
    projects: [],
    itineraries: [],
    videos: [],
    instagramPosts: [
      anInstagramPost({ publishedDate: '2018-01-01T00:00:00.000Z' }),
    ],
    xPosts,
  })

  assert.deepEqual(
    rssItems(feed.rss2()).filter((item) => item.category === 'Instagram'),
    []
  )
})

test('an old blog post stays in the everything feed, however many social posts are newer', async () => {
  const xPosts = Array.from({ length: 101 }, (_unused, index) =>
    anXPost({
      url: `https://x.com/michaelfromyeg/status/${index}`,
      publishedDate: '2026-06-01T00:00:00.000Z',
    })
  )

  const feed = await buildEverythingFeed({
    posts: [
      aPost({ slug: 'old-post', publishedDate: '2018-01-01T12:00:00.000Z' }),
    ],
    projects: [],
    itineraries: [],
    videos: [],
    instagramPosts: [],
    xPosts,
  })

  assert.equal(
    rssItems(feed.rss2()).at(-1)?.link,
    'https://michaeldemar.co/blog/old-post'
  )
})

test('the blog feed keeps every post, however many there are', async () => {
  const posts = Array.from({ length: 201 }, (_unused, index) =>
    aPost({ slug: `post-${index}` })
  )

  const feed = await buildBlogFeed(posts)

  assert.equal(rssItems(feed.rss2()).length, 201)
})
