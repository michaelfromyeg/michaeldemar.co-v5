'use client'

import React from 'react'
import { useTheme } from 'next-themes'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { MessageCircle } from 'lucide-react'

// Public giscus identifiers for this repo's Discussions (from giscus.app).
const GISCUS_REPO = 'michaelfromyeg/michaeldemar.co-v5'
const GISCUS_REPO_ID = 'R_kgDONh94jg'
const GISCUS_CATEGORY = 'Announcements'
const GISCUS_CATEGORY_ID = 'DIC_kwDONh94js4Clhao'

interface CommentsProps {
  slug: string
  title: string
}

export function Comments({ slug }: CommentsProps) {
  const { resolvedTheme } = useTheme()
  const commentsRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    const container = commentsRef.current
    if (!container) return

    // Re-running (e.g. on theme change) must replace the old widget, not add a second one
    container.replaceChildren()

    const script = document.createElement('script')
    script.src = 'https://giscus.app/client.js'

    // Required parameters
    script.setAttribute('data-repo', GISCUS_REPO)
    script.setAttribute('data-repo-id', GISCUS_REPO_ID)
    script.setAttribute('data-category', GISCUS_CATEGORY)
    script.setAttribute('data-category-id', GISCUS_CATEGORY_ID)

    // Optional parameters
    script.setAttribute('data-mapping', 'specific')
    script.setAttribute('data-term', `blog/${slug}`)
    script.setAttribute(
      'data-theme',
      resolvedTheme === 'dark' ? 'dark' : 'light'
    )
    script.setAttribute('data-reactions-enabled', '1')
    script.setAttribute('data-emit-metadata', '0')
    script.setAttribute('data-input-position', 'top')
    script.setAttribute('data-lang', 'en')
    script.setAttribute('data-loading', 'lazy')

    script.crossOrigin = 'anonymous'
    script.async = true

    container.appendChild(script)
  }, [slug, resolvedTheme])

  return (
    <Card className="mt-8">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-2xl">
          <MessageCircle className="h-5 w-5" />
          Comments
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div ref={commentsRef} className="giscus" />
      </CardContent>
    </Card>
  )
}

export default Comments
