export const SITE_URL = 'https://michaeldemar.co'

// Single source for profile links: the footer renders them and the Person
// structured data lists them as sameAs, so search engines tie them to the site.
export const SOCIAL_PROFILES = {
  github: 'https://github.com/michaelfromyeg',
  twitter: 'https://twitter.com/michaelfromyeg',
  linkedin: 'https://linkedin.com/in/michaelfromyeg',
  facebook: 'https://facebook.com/michaelfromyeg',
  instagram: 'https://instagram.com/michaelfromyeg',
  youtube: 'https://youtube.com/@michaelfromyeg',
  stackoverflow: 'https://stackoverflow.com/users/10660585/michael-demarco',
} as const

export const person = {
  '@type': 'Person',
  '@id': `${SITE_URL}/#person`,
  name: 'Michael DeMarco',
  url: SITE_URL,
  image: `${SITE_URL}/images/me.webp`,
  jobTitle: 'Software Engineer',
  worksFor: {
    '@type': 'Organization',
    name: 'Rowspace',
    url: 'https://www.rowspace.ai',
  },
  alumniOf: {
    '@type': 'CollegeOrUniversity',
    name: 'University of British Columbia',
    sameAs: 'https://www.ubc.ca',
  },
  sameAs: Object.values(SOCIAL_PROFILES),
}
