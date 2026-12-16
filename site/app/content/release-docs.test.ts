import { describe, expect, it, vi } from "vitest";
import Page, { generateMetadata } from "../(docs)/releases/[version]/page";
import { RELEASE_DOCUMENTS } from "./release-docs";

vi.mock("next/navigation", () => ({
  usePathname: () => "/releases",
  notFound: () => {
    throw new Error("notFound");
  },
}));
vi.mock("next/link", () => ({ default: "a" }));

const at = (version: string) => ({ params: Promise.resolve({ version }) });

describe("a release's address", () => {
  it("lists the releases newest first, by number and not by spelling", () => {
    const versions = RELEASE_DOCUMENTS.map(({ version }) => version);

    expect(versions.indexOf("0.10")).toBeLessThan(versions.indexOf("0.9"));
    expect(versions.at(-1)).toBe("0.1");
  });

  it("gives a search engine the page's own title and opening", async () => {
    const metadata = await generateMetadata(at("0.36"));

    expect(JSON.stringify(metadata.title)).toContain("0.36: Open a whole test run in your browser");
    expect(metadata.description).toMatch(/^A recorded test run is now a page/);
  });

  it("is not found for a version that was never published", async () => {
    expect(await generateMetadata(at("0.7"))).toEqual({});
    await expect(Page(at("0.7"))).rejects.toThrow("notFound");
  });
});
