import type { Heading, Root } from 'mdast'

type Node = { type: string; children?: Node[] }

function collectHeadings(node: Node, out: Heading[]) {
  if (node.type === 'heading') out.push(node as Heading)
  node.children?.forEach((child) => collectHeadings(child, out))
}

// The page template renders the title as the only <h1>. Notion content that
// uses "Heading 1" would add a second one, so when a document uses h1 we shift
// every heading down a level (keeping their relative hierarchy). Content that
// already starts at h2 is left alone.
export function remarkDemoteHeadings() {
  return (tree: Root) => {
    const headings: Heading[] = []
    collectHeadings(tree as Node, headings)
    if (!headings.some((heading) => heading.depth === 1)) return

    for (const heading of headings) {
      heading.depth = Math.min(heading.depth + 1, 6) as Heading['depth']
    }
  }
}
