import Link from "next/link";
import { GITHUB } from "../links";
import Mark from "./Mark";
import SiteSearch from "./SiteSearch";

/** The classes that show a link from a viewport width up. */
const SHOWN = {
  sm: "hidden sm:inline",
  lg: "hidden lg:inline",
  xl: "hidden xl:inline",
} as const;

/** The landing sections in page order, then the pages; each arrives when there is room for it on one line. */
const SECTIONS = [
  { href: "/#questions", label: "Explore", from: "sm" },
  { href: "/#agents", label: "For agents", from: "sm" },
  { href: "/#visual-review", label: "Visual review", from: "lg" },
  { href: "/#integrate", label: "Start here", from: "lg" },
  { href: "/#fit", label: "Fit", from: "lg" },
  { href: "/docs", label: "Docs", from: "sm" },
  { href: "/blog", label: "Blog", from: "xl" },
  { href: "/releases", label: "Releases", from: "xl" },
] as const;

/** Sticky, on its own translucent ground so the page runs under it. */
export default function SiteHeader() {
  return (
    <header className="sticky top-0 z-50 border-b border-hairline/70 bg-deep/80 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 max-[359px]:px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 sm:gap-3">
          <Mark />
          {/* The wordmark tightens rather than disappears: a phone-width header
              carries the name, the search control and the repository at once. */}
          <span className="text-xs font-medium tracking-[0.1em] text-ivory max-[359px]:tracking-normal sm:text-sm sm:tracking-[0.22em]">
            VARIANCE&nbsp;AUTHORITY
          </span>
        </Link>
        <nav
          aria-label="Site"
          className="flex items-center gap-2.5 text-sm text-quiet sm:gap-4 md:gap-6"
        >
          {SECTIONS.map((section) => (
            <Link
              key={section.href}
              href={section.href}
              className={`transition-colors hover:text-ivory ${SHOWN[section.from]}`}
            >
              {section.label}
            </Link>
          ))}
          <SiteSearch />
          <a
            href={GITHUB}
            className="rounded-lg border border-hairline px-2.5 py-1.5 text-ivory transition-colors hover:border-orange/60 sm:px-3"
          >
            GitHub
          </a>
        </nav>
      </div>
    </header>
  );
}
