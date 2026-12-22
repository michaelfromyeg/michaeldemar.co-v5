# `michaeldemar.co`

This is my new website. Welcome.

## Publishing

Content lives in Notion and is fetched when Vercel builds the site, so publishing is: set the page's status in Notion, then rebuild production. No local commands or commits.

To rebuild, any of:

- Wait. The `Publish` workflow (`.github/workflows/publish.yml`) rebuilds daily at 10:17 UTC.
- Run it now: `gh workflow run publish.yml`, or the "Run workflow" button on the Actions tab (works from the GitHub mobile app).
- Optional, for instant publishing: add a Notion database automation on the blog database, "when Status is set to Published, send webhook", pointed at the deploy hook URL.

One-time setup: create a deploy hook for the `main` branch in Vercel (Project Settings -> Git -> Deploy Hooks) and save its URL as the `VERCEL_DEPLOY_HOOK_URL` repository secret (`gh secret set VERCEL_DEPLOY_HOOK_URL`). Treat the URL as a secret: anyone who has it can trigger builds. If you also paste it into a Notion automation, it lives in two places; to rotate it, replace the hook in Vercel and update both.

GitHub turns off scheduled workflows in a public repo after 60 days without a commit, and emails you when it does. If the daily rebuild stops, re-enable it with `gh workflow enable publish.yml`.

The JSON in `src/data/` is only a snapshot for CI and `npm run quickbuild`; production never reads the committed copy, so it does not need refreshing to publish.

## TO-DOs

- [ ] Better search
- [ ] Better Notion content handling (YouTube previews, to-do lists)
- [ ] Re-build `shadcn` components
- [ ] Re-do color scheme to look good with regular `shadcn` components
- [ ] Audit common patterns: tags, cards, card grids
- [ ] Update travel content
- [ ] Finish implementing globe, with trip picker
