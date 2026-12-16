import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/blog/the-missing-line",
  notFound: () => {
    throw new Error("not found");
  },
}));
vi.mock("next/link", () => ({ default: "a" }));

const { generateMetadata, default: BlogPost } = await import("../(docs)/blog/[slug]/page");

const params = (slug: string) => ({ params: Promise.resolve({ slug }) });

describe("a blog post", () => {
  it("is described by its own title and opening", async () => {
    const metadata = await generateMetadata(params("the-missing-line"));
    expect(metadata.title).toContain("How can every line be tested");
    expect(metadata.description).toContain("TanStack Query");
  });

  it("is not found under a name nobody wrote", async () => {
    expect(await generateMetadata(params("no-such-post"))).toEqual({});
    await expect(BlogPost(params("no-such-post"))).rejects.toThrow("not found");
  });
});
