/** @type {import('next-sitemap').IConfig} */
module.exports = {
  siteUrl: 'https://michaeldemar.co',
  generateRobotsTxt: false,
  changefreq: 'weekly',
  priority: 0.7,
  sitemapSize: 7000,
  exclude: [
    '/api/*',
    '/_next/*',
    '/static/*',
    '/404',
    '/500',
    '/icon.png',
    '/apple-icon.png',
    '/feed.xml',
    '/feed/*',
  ],
  // /blog and /design read ?page= so they render dynamically, and next-sitemap
  // only discovers static routes from the build manifest.
  additionalPaths: async (config) => [
    await config.transform(config, '/blog'),
    await config.transform(config, '/design'),
  ],
  generateIndexSitemap: false,
}
