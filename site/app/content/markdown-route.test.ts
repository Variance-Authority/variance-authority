import { describe, expect, it } from "vitest";
import { GET as documentMarkdown } from "../(docs)/docs/[slug]/index.md/route";
import { GET as docsMarkdown } from "../(docs)/docs/index.md/route";
import { documentHeadings } from "./markdown-text";
import { searchCorpus } from "./search-corpus";

/**
 * The proxy sends a reader that asks for Markdown to a page's `index.md`
 * address; these are the answers those addresses give, a fixed page and a
 * generated one. That the framework routes the rewrite here is its own to prove.
 */
describe("a page's Markdown address", () => {
  it.each([
    ["/docs/index.md", () => docsMarkdown()],
    [
      "/docs/tests/index.md",
      () =>
        documentMarkdown(new Request("https://variance-authority.dev/docs/tests/index.md"), {
          params: Promise.resolve({ slug: "tests" }),
        }),
    ],
  ])("%s answers with Markdown, typed text/markdown", async (_address, get) => {
    const response = await get();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    const body = await response.text();
    expect(body).toMatch(/^# \S/m);
    expect(body).not.toMatch(/<html|<head|<body/i);
  });
});


describe("tutorial routes and existing documentation anchors", () => {
  it.each([
    ["tutorials", "Learn by doing"],
    ["tutorial-source", "Follow a function’s imports"],
    ["tutorial-ui-evidence", "Read a visual report when no pixels changed"],
    ["tutorial-test-evidence", "Read recorded test evidence"],
    ["how-to-choose-tests", "Choose tests for an edit"],
    ["how-to-check-public-api", "Compare a package’s public API before release"],
  ])("serves /docs/%s/index.md directly", async (slug, heading) => {
    const response = await documentMarkdown(new Request(`https://variance-authority.dev/docs/${slug}/index.md`), {
      params: Promise.resolve({ slug }),
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toContain(`# ${heading}`);
  });

  it("indexes the public API guide at its canonical route", () => {
    const entries = searchCorpus().filter(({ path, hash }) => path === "/docs/how-to-check-public-api" && hash === "");
    expect(entries).toHaveLength(1);
  });

  it("keeps the previous overview anchors in its Markdown", async () => {
    const response = await docsMarkdown();
    const body = await response.text();
    for (const id of [
      "what-each-answer-needs", "what-do-you-need-to-do", "follow-a-task-through-to-a-result",
      "give-your-coding-agent-the-same-evidence",
      "start-from-the-tools-you-already-use", "understand-the-model-when-you-need-it",
    ]) expect(body).toContain(`id="${id}"`);
    expect(documentHeadings(body).map(({ id }) => id)).toContain("follow-one-change-through");
  });
});
