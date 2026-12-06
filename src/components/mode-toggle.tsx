'use client'

import * as React from 'react'
import { Moon, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'

export function ModeToggle() {
  const { setTheme, resolvedTheme } = useTheme()

  return (
    <button
      // resolvedTheme, not theme: theme is 'system' until the first click
      onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
      className="hover:bg-accent relative flex h-9 w-9 items-center justify-center rounded-md transition-colors"
    >
      <Sun className="h-[1.2rem] w-[1.2rem] scale-100 rotate-0 transition-all dark:scale-0 dark:-rotate-90" />
      <Moon className="absolute h-[1.2rem] w-[1.2rem] scale-0 rotate-90 transition-all dark:scale-100 dark:rotate-0" />
      <span className="sr-only">Toggle theme</span>
    </button>
  )
}
