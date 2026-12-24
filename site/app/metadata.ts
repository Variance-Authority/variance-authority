import type { Metadata } from "next";
import { markdownAddress } from "./content/routed-docs";

export const SITE =
  process.env.SITE_URL ?? "https://variance-authority.dev";
export const SITE_NAME = "Variance Authority";
export const ROOT_TITLE = "Variance Authority — Understand the code. Investigate the behavior. Check the work.";
export const ROOT_DESCRIPTION =
  "Tools for people and coding agents to find where to edit, inspect what runs, and check what a change did, using source, recorded and live evidence.";

export interface ShareCard {
  readonly url: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
}

/** Metadata for a page in the public reading order. */
export function pageMetadata(
  path: string,
  title: string,
  description: string,
  card?: ShareCard,
): Metadata {
  const shareTitle = `${title} — ${SITE_NAME}`;
  const markdown = markdownAddress(path);

  return {
    title,
    description,
    alternates: {
      canonical: path,
      types: markdown ? { "text/markdown": markdown } : undefined,
    },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      url: path,
      title: shareTitle,
      description,
      images: card ? [card] : [],
    },
    twitter: {
      card: card ? "summary_large_image" : "summary",
      title: shareTitle,
      description,
      images: card ? [card] : [],
    },
  };
}
