import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Root } from 'mdast'
import { remarkDemoteHeadings } from './remark-demote-headings'

function heading(depth: 1 | 2 | 3 | 4 | 5 | 6, text: string) {
  return {
    type: 'heading' as const,
    depth,
    children: [{ type: 'text' as const, value: text }],
  }
}

function depthsAfterTransform(tree: Root) {
  remarkDemoteHeadings()(tree)
  return tree.children.map((node) =>
    node.type === 'heading' ? node.depth : null
  )
}

test('demotes every heading one level when the content uses h1', () => {
  const tree: Root = {
    type: 'root',
    children: [heading(1, 'Intro'), heading(2, 'Setup'), heading(3, 'Details')],
  }

  assert.deepEqual(depthsAfterTransform(tree), [2, 3, 4])
})

test('leaves content that already starts at h2 unchanged', () => {
  const tree: Root = {
    type: 'root',
    children: [
      heading(2, 'Route'),
      heading(3, 'Day one'),
      heading(2, 'Where I stayed'),
    ],
  }

  assert.deepEqual(depthsAfterTransform(tree), [2, 3, 2])
})

test('caps demoted headings at h6', () => {
  const tree: Root = {
    type: 'root',
    children: [heading(1, 'Top'), heading(6, 'Deepest')],
  }

  assert.deepEqual(depthsAfterTransform(tree), [2, 6])
})

test('finds headings nested inside other nodes', () => {
  const nested = heading(1, 'Quoted heading')
  const tree: Root = {
    type: 'root',
    children: [{ type: 'blockquote', children: [nested] }],
  }

  remarkDemoteHeadings()(tree)

  assert.equal(nested.depth, 2)
})
