// Imports the account's own posts from an X archive into src/data/x.json and
// their photos into public/x-files/. Run by hand with the archive's `data`
// folder: npm run import-x-archive -- ~/Downloads/twitter-export/data
import fs from 'fs/promises'
import path from 'path'
import sharp from 'sharp'
import {
  parseArchiveAccount,
  parseArchivePosts,
  type XPost,
} from '../src/lib/x'

const OUTPUT_PATH = path.join(process.cwd(), 'src/data/x.json')
const IMAGE_FOLDER = 'x-files'
const IMAGE_WIDTH = 1080

// Photos are re-encoded like the rest of the site's images. One already in
// the site is kept, so a newer archive only adds what is new.
async function savePhoto(archiveDir: string, fileName: string) {
  const name = `${path.parse(fileName).name}.webp`
  const filePath = path.join(process.cwd(), 'public', IMAGE_FOLDER, name)
  try {
    await fs.access(filePath)
  } catch {
    await sharp(path.join(archiveDir, 'tweets_media', fileName))
      .rotate()
      .resize({ width: IMAGE_WIDTH, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toFile(filePath)
  }
  return `/${IMAGE_FOLDER}/${name}`
}

async function main() {
  const archiveDir = process.argv[2]
  if (!archiveDir) {
    throw new Error(
      "Pass the archive's data folder: npm run import-x-archive -- <path to data>"
    )
  }

  const account = parseArchiveAccount(
    await fs.readFile(path.join(archiveDir, 'account.js'), 'utf8')
  )
  const archivePosts = parseArchivePosts(
    await fs.readFile(path.join(archiveDir, 'tweets.js'), 'utf8'),
    account
  )

  await fs.mkdir(path.join(process.cwd(), 'public', IMAGE_FOLDER), {
    recursive: true,
  })
  const posts: XPost[] = []
  for (const post of archivePosts) {
    const images: string[] = []
    for (const fileName of post.photoFiles) {
      images.push(await savePhoto(archiveDir, fileName))
    }
    posts.push({
      id: post.id,
      url: post.url,
      text: post.text,
      publishedDate: post.publishedDate,
      images,
    })
  }

  await fs.writeFile(OUTPUT_PATH, JSON.stringify({ posts }, null, 2) + '\n')
  console.log(`Imported ${posts.length} posts from @${account.username}`)
}

main().catch((error) => {
  console.error('Error importing the X archive:', error)
  process.exit(1)
})
