import { describe, expect, it, vi } from "vitest";
import Page, { generateMetadata } from "../(docs)/compare/[slug]/page";
import { COMPARE_DOCUMENTS } from "./compare-docs";
import { routedDocument } from "./routed-docs";

vi.mock("next/navigation", () => ({
  usePathname: () => "/compare",
  notFound: () => {
    throw new Error("notFound");
  },
}));
vi.mock("next/link", () => ({ default: "a" }));

const at = (slug: string) => ({ params: Promise.resolve({ slug }) });

describe("a comparison page's address", () => {
  it("gives a search engine a title and a description no other comparison page has", async () => {
    const pages = await Promise.all(COMPARE_DOCUMENTS.map(({ slug }) => generateMetadata(at(slug))));
    const descriptions = pages.map(({ description }) => description);

    expect(pages.map(({ title }) => JSON.stringify(title))).toEqual(
      COMPARE_DOCUMENTS.map(({ title }) => expect.stringContaining(JSON.stringify(title).slice(1, -1))),
    );
    expect(new Set(COMPARE_DOCUMENTS.map(({ title }) => title)).size).toBe(COMPARE_DOCUMENTS.length);
    expect(descriptions.filter((description) => !description)).toEqual([]);
    expect(new Set(descriptions).size).toBe(COMPARE_DOCUMENTS.length);
  });

  it("serves the page's own Markdown", () => {
    expect(routedDocument("/compare/codecov-patch")?.sourcePath).toBe("docs/compare/codecov-patch.md");
  });

  it("is not found for a tool that has no page", async () => {
    expect(await generateMetadata(at("nope"))).toEqual({});
    await expect(Page(at("nope"))).rejects.toThrow("notFound");
  });
});
