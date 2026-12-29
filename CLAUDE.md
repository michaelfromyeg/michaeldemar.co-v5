# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Development
npm run dev              # Start dev server with Turbopack (http://localhost:3000)
npm start                # Start the production server (after build)

# Build
npm run build            # next build (prebuild + postbuild run automatically)
npm run quickbuild       # next build with --ignore-scripts (skips prebuild data fetch)

# Linting and formatting
npm run lint             # oxlint (config in .oxlintrc.json)
npm run typecheck        # tsc --noEmit
npm test                 # node:test unit tests (src/**/*.test.ts, scripts/**/*.test.ts, via tsx)
npm run format           # Prettier (write)
npm run format:check     # Prettier (check only)

# Data generation (invoked by prebuild, can be run manually)
npm run generate-data    # Fetch content from Notion → src/data/*.json
npm run find-subdomains  # Query Cloudflare → src/data/subdomains.json
npm run fetch-youtube    # Fetch the channel's RSS feed → src/data/youtube.json (no secrets needed)
npm run fetch-instagram  # Fetch posts from the Instagram API → src/data/instagram.json + public/instagram-files/

# Run by hand, not part of prebuild
npm run import-x-archive -- <archive>/data  # Import posts from an X account archive → src/data/x.json + public/x-files/
X_ACCESS_TOKEN=... npm run sync-x           # Add posts made since the last run, from the X API (costs money per post read)
```

`prebuild` runs `find-subdomains`, `generate-data`, `fetch-youtube`, then `fetch-instagram`. `postbuild` runs `next-sitemap` (config in `next-sitemap.config.js`). Use `quickbuild` when iterating on the site without re-fetching from Notion/Cloudflare.

Unit tests use `node:test` and live next to the code as `*.test.ts`. CI (`.github/workflows/ci.yml`) runs lint, typecheck, tests and quickbuild.

## Architecture

This is a Next.js 16 (App Router, React 19, Turbopack) personal website. Content is sourced from Notion at build time and served as static JSON.

### Content Pipeline

1. **Notion databases** store blog posts, design projects, and travel itineraries (with waypoints).
2. **`scripts/generate-data.ts`** fetches via `@notionhq/client`, converts blocks to Markdown with `notion-to-md`, downloads any `prod-files-secure.s3` assets, and re-encodes images to WebP via `sharp` (max 1920×1080, quality 80). Output: `src/data/{blog,design,travel}.json`; assets land in `public/{blog,design,travel}-files/<itemId>/`.
3. **`scripts/find-subdomains.ts`** queries the Cloudflare DNS API and writes `src/data/subdomains.json`.
4. **`scripts/fetch-youtube.ts`** reads the YouTube channel's RSS feed (latest 15 videos) and writes `src/data/youtube.json`, which only the everything feed uses. If YouTube is unreachable it warns and keeps the committed snapshot instead of failing the build.
5. **`scripts/fetch-instagram.ts`** reads every post from the Instagram API (one request per 100 posts) and writes `src/data/instagram.json`, which only the everything feed uses. Each post's cover image is saved once as `public/instagram-files/<postId>.webp` (Instagram's own image URLs expire) and reused after that, so commit new ones. If Instagram is unreachable it warns and keeps the committed snapshot; a rejected token fails the build.
6. **`scripts/import-x-archive.ts`** is run by hand, not in `prebuild`. It reads an X account archive (x.com Settings -> Your account -> Download an archive of your data) and writes the account's own posts to `src/data/x.json`, which only the everything feed uses. Retweets and replies to other people are left out, and a thread becomes one post. Photos are saved as `public/x-files/<tweetId>-<mediaId>.webp`; videos and GIFs are not copied.
7. **`scripts/sync-x.ts`** adds posts made since then, from the X API, by the same rules. It is also not in `prebuild`: X charges for every post read and its login token changes every couple of hours, so it runs outside Vercel with a fresh `X_ACCESS_TOKEN`, and its changes to `src/data/x.json` and `public/x-files/` are committed. `newestId` in `x.json` is the newest tweet already read, so each run asks only for newer ones.
8. **Pages** import these JSON files directly — no runtime Notion calls.

The image-processing step is idempotent: existing files in `public/*-files/` are reused, so re-running `generate-data` is cheap after the first run.

### Key Directories

- `src/app/` — Next.js App Router pages (blog, design, travel, resume, bio, about, subdomains, feed.xml, sitemap)
- `src/lib/notion/` — Notion integration
  - `index.ts` — client init, env validation, shared image/content processing
  - `blog.ts`, `design.ts`, `travel.ts` — per-database fetchers
  - `fetch.ts` — HTTP helpers (cover images are handled in `index.ts`)
  - `types.ts` — `BlogPost`, `DesignProject`, `TravelItinerary`, `Waypoint` + type guards
- `src/lib/feed.ts` — RSS feeds. Every source is mapped to a `FeedEntry`; `/feed.xml` is blog-only, `/feed/all.xml` merges every source, keeping only the 100 newest social posts (Instagram and X together). To add a source, write a `*Entries` mapper and add it to `buildEverythingFeed`.
- `src/components/ui/` — shadcn/ui components (config in `components.json`)
- `src/components/mdx/` — MDX rendering components used by `next-mdx-remote`
- `src/data/` — generated JSON, committed so CI and `quickbuild` work without Notion/Cloudflare secrets. `cv.json`/`resume.json` are hand-edited, not generated.
- `public/*-files/` — processed images, committed
- `scripts/` — prebuild scripts (run via `tsx`)

### Environment Variables

For `generate-data` (validated at import time in `src/lib/notion/index.ts`):

- `NOTION_TOKEN`
- `NOTION_BLOG_DATABASE_ID`
- `NOTION_DESIGN_DATABASE_ID`
- `NOTION_TRAVEL_DATABASE_ID` (one database with two data sources, which `travel.ts` finds by name: `Itineraries` and `Waypoints`)

For `find-subdomains`:

- `CF_ZONE_ID`
- `CF_API_TOKEN`

For `fetch-instagram`:

- `INSTAGRAM_ACCESS_TOKEN` — a Business Integration System User token from the Meta app's "API setup with Unified login", with `instagram_basic`. It is configured not to expire.

### Conventions

- Path alias: `@/*` → `./src/*` (tsconfig.json)
- Permanent redirects to `notions.michaeldemar.co` for `/notions`, `/bookmarks`, `/wikipedia`, `/uses`, `/quotes`, `/inspirations`, `/til` (see `next.config.ts`)
- Styling: Tailwind CSS + `prettier-plugin-tailwindcss` (class ordering is enforced by formatter)
