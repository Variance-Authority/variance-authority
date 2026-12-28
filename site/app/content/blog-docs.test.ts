import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/blog/the-missing-line",
  notFound: () => {
    throw new Error("not found");
  },
}));
vi.mock("next/link", () => ({ default: "a" }));

const { default: BlogIndex } = await import("../(docs)/blog/page");
const { generateMetadata, default: BlogPost } = await import("../(docs)/blog/[slug]/page");

const params = (slug: string) => ({ params: Promise.resolve({ slug }) });

it("uses the blog label on the index and development editions", async () => {
  const post = await BlogPost(params("its-friday-2026-09-25"));
  expect({
    index: BlogIndex().props.eyebrow,
    post: post.props.eyebrow,
  }).toEqual({ index: "Blog", post: "Blog" });
});

describe("a blog post", () => {
  it("is described by its own title and opening", async () => {
    const metadata = await generateMetadata(params("the-missing-line"));
    expect(metadata.title).toContain("Full marks for a broken function");
    expect(metadata.description).toContain("five lines");
  });

  it.each([
    ["2026-09-25", "A coloured line"],
    ["2026-10-02", "Two tests can run"],
    ["2026-10-09", "A test file can spend time"],
    ["2026-10-16", "A useful question"],
    ["2026-10-23", "A test can say"],
    ["2026-10-30", "A flaky test"],
    ["2026-11-06", "A test result"],
    ["2026-11-13", "A merge queue"],
    ["2026-11-20", "A test may begin"],
    ["2026-11-27", "A test record"],
    ["2026-12-04", "Test selection asks"],
    ["2026-12-11", "A test suite may reach"],
    ["2026-12-21", "A tool can choose"],
    ["2026-12-28", "A test-selection tool"],
  ])("describes retrospective %s by its subject", async (date, opening) => {
    const metadata = await generateMetadata(params(`its-friday-${date}`));
    expect(metadata.description).toMatch(new RegExp(`^${opening}`));
  });

  it("is not found under a name nobody wrote", async () => {
    expect(await generateMetadata(params("no-such-post"))).toEqual({});
    await expect(BlogPost(params("no-such-post"))).rejects.toThrow("not found");
  });
});
