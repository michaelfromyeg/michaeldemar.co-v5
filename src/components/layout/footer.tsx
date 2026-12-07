import Link from 'next/link'
import Image from 'next/image'
import { Mail, MessageSquare, History } from 'lucide-react'
import {
  FaGithub,
  FaXTwitter,
  FaLinkedin,
  FaFacebook,
  FaInstagram,
  FaYoutube,
} from 'react-icons/fa6'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { SOCIAL_PROFILES } from '@/lib/profiles'

// Footer is a server component on statically rendered pages, so this is the
// build year; every deploy refreshes it.
const year = new Date().getFullYear()

export default function Footer() {
  return (
    <footer className="border-t">
      <div className="container mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-10 sm:px-6 md:h-auto md:flex-row md:py-4 lg:px-8">
        <div className="flex flex-col items-center gap-4 px-8 md:flex-row md:gap-2 md:px-0">
          <div className="flex flex-col items-center gap-2 md:items-start">
            <p className="text-muted-foreground text-center text-sm leading-loose md:text-left">
              {`© Michael DeMarco ${year}`}
            </p>
            <Popover>
              <PopoverTrigger className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-sm">
                <History className="h-4 w-4" />
                <code>Go back in time</code>
              </PopoverTrigger>
              <PopoverContent className="w-48">
                <div className="flex flex-col gap-2">
                  {[4, 3, 2, 1].map((version) => (
                    <Link
                      key={version}
                      href={`https://michaelfromyeg.github.io/michaeldemar.co-v${version}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-muted-foreground hover:text-foreground text-sm"
                    >
                      v{version}
                    </Link>
                  ))}
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-4 md:justify-end">
          <Link
            href="https://michaelfromorg.github.io/ubc-webring/"
            target="_blank"
            rel="noreferrer"
            className="hover:bg-accent rounded-2xl p-2"
          >
            <Image
              src="/ubc-coa.svg"
              alt="UBC Web Ring"
              width={14}
              height={20}
              className="h-5 w-auto"
            />
            <span className="sr-only">Ring</span>
          </Link>
          <Link
            href={SOCIAL_PROFILES.github}
            target="_blank"
            rel="noreferrer"
            className="hover:bg-accent rounded-2xl p-2"
          >
            <FaGithub className="h-5 w-5" />
            <span className="sr-only">GitHub</span>
          </Link>
          <Link
            href={SOCIAL_PROFILES.twitter}
            target="_blank"
            rel="noreferrer"
            className="hover:bg-accent rounded-2xl p-2"
          >
            <FaXTwitter className="h-5 w-5" />
            <span className="sr-only">Twitter</span>
          </Link>
          <Link
            href={SOCIAL_PROFILES.linkedin}
            target="_blank"
            rel="noreferrer"
            className="hover:bg-accent rounded-2xl p-2"
          >
            <FaLinkedin className="h-5 w-5" />
            <span className="sr-only">LinkedIn</span>
          </Link>
          <Link
            href={SOCIAL_PROFILES.facebook}
            target="_blank"
            rel="noreferrer"
            className="hover:bg-accent rounded-2xl p-2"
          >
            <FaFacebook className="h-5 w-5" />
            <span className="sr-only">Facebook</span>
          </Link>
          <Link
            href={SOCIAL_PROFILES.instagram}
            target="_blank"
            rel="noreferrer"
            className="hover:bg-accent rounded-2xl p-2"
          >
            <FaInstagram className="h-5 w-5" />
            <span className="sr-only">Instagram</span>
          </Link>
          <Link
            href={SOCIAL_PROFILES.youtube}
            target="_blank"
            rel="noreferrer"
            className="hover:bg-accent rounded-2xl p-2"
          >
            <FaYoutube className="h-5 w-5" />
            <span className="sr-only">YouTube</span>
          </Link>
          <Link
            href={SOCIAL_PROFILES.stackoverflow}
            target="_blank"
            rel="noreferrer"
            className="hover:bg-accent rounded-2xl p-2"
          >
            <MessageSquare className="h-5 w-5" />
            <span className="sr-only">Stack Overflow</span>
          </Link>
          <Link
            href="mailto:michaelfromyeg@gmail.com"
            target="_blank"
            rel="noreferrer"
            className="hover:bg-accent rounded-2xl p-2"
          >
            <Mail className="h-5 w-5" />
            <span className="sr-only">E-mail</span>
          </Link>
        </div>
      </div>
    </footer>
  )
}
