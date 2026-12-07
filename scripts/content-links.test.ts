import { test } from 'node:test'
import assert from 'node:assert/strict'
import { notionPageId, rewriteContentLinks } from './content-links'

const POST_ID = '166c4188fa0e80e2830bd87d99d95caf'
const sitePaths = new Map([
  [POST_ID, '/blog/so-you-want-to-be-a-computer-scientist'],
])

test('points links to published pages at their site URL', () => {
  const markdown = `See [Overleaf](/${POST_ID}) for more.`

  assert.equal(
    rewriteContentLinks(markdown, sitePaths),
    'See [Overleaf](/blog/so-you-want-to-be-a-computer-scientist) for more.'
  )
})

test('drops block anchors from links to published pages', () => {
  const markdown = `[Frontend Masters](/${POST_ID}#167c4188fa0e804b9369d8262f19dbfe)`

  assert.equal(
    rewriteContentLinks(markdown, sitePaths),
    '[Frontend Masters](/blog/so-you-want-to-be-a-computer-scientist)'
  )
})

test('drops Notion query strings such as ?pvs=21', () => {
  const markdown = `[Overleaf](/${POST_ID}?pvs=21)`

  assert.equal(
    rewriteContentLinks(markdown, sitePaths),
    '[Overleaf](/blog/so-you-want-to-be-a-computer-scientist)'
  )
})

test('points links to unpublished pages at notion.so', () => {
  const markdown = '[csjobs2](/12cc4188fa0e80808d8af63672a59269)'

  assert.equal(
    rewriteContentLinks(markdown, sitePaths),
    '[csjobs2](https://www.notion.so/12cc4188fa0e80808d8af63672a59269)'
  )
})

test('leaves ordinary site and external links alone', () => {
  const markdown =
    '![cover](/blog-files/arpro/000-award.webp) and [docs](https://example.com/abc)'

  assert.equal(rewriteContentLinks(markdown, sitePaths), markdown)
})

test('makes absolute links to this site relative', () => {
  const markdown =
    '[sitemap view](https://www.michaeldemar.co/sitemap) and [home](https://michaeldemar.co)'

  assert.equal(
    rewriteContentLinks(markdown, sitePaths),
    '[sitemap view](/sitemap) and [home](/)'
  )
})

test('leaves look-alike domains alone', () => {
  const markdown = '[other](https://michaeldemar.co.uk/page)'

  assert.equal(rewriteContentLinks(markdown, sitePaths), markdown)
})

test('normalizes dashed Notion ids to the form used in links', () => {
  assert.equal(
    notionPageId('166c4188-fa0e-80e2-830b-d87d99d95caf'),
    '166c4188fa0e80e2830bd87d99d95caf'
  )
})
