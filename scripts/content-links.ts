// notion-to-md renders a mention of another Notion page (or a "link to block")
// as a root-relative link like `/166c4188fa0e80e2830bd87d99d95caf#<blockId>`,
// which 404s on this site. Point it at the page's URL on this site when the
// page is published here, and at notion.so otherwise. Block anchors are
// dropped: rendered posts have no per-block ids to jump to.
// Absolute links back to this site (either host) go through the www -> apex
// redirect; keep them relative instead.
const OWN_SITE_LINK = /\]\(https?:\/\/(?:www\.)?michaeldemar\.co(?=[/)])\/?/g

const NOTION_PAGE_LINK =
  /\]\(\/([0-9a-f]{32})(?:\?[^)#\s]*)?(?:#[0-9a-f]{32})?\)/g

export function rewriteContentLinks(
  markdown: string,
  sitePathByPageId: ReadonlyMap<string, string>
): string {
  return markdown
    .replace(OWN_SITE_LINK, '](/')
    .replace(NOTION_PAGE_LINK, (_match, pageId: string) => {
      const target =
        sitePathByPageId.get(pageId) ?? `https://www.notion.so/${pageId}`
      return `](${target})`
    })
}

export function notionPageId(id: string): string {
  return id.replaceAll('-', '')
}
