import type { AnchorHTMLAttributes } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { expect, it, vi } from "vitest";
import MarkdownDocument from "./components/MarkdownDocument";
import { productDocument } from "./content/product-docs";
import { describeIdReferences, inDocs, type PageModule } from "./id-references.fixture";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  notFound: () => {
    throw new Error("notFound");
  },
}));
vi.mock("next/link", () => ({
  default: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} />,
}));

/** Every page under `/docs`. */
await describeIdReferences(
  import.meta.glob<PageModule>("./\\(docs\\)/docs/**/page.tsx", { eager: true }),
  inDocs,
  80,
);


it("preserves saved anchors in rendered documentation", () => {
  for (const [slug, ids] of [
    ["overview", ["what-each-answer-needs", "what-do-you-need-to-do", "follow-a-task-through-to-a-result", "give-your-coding-agent-the-same-evidence", "start-from-the-tools-you-already-use", "understand-the-model-when-you-need-it"]],
    ["a-b-testing", ["a-pair-with-an-undeclared-difference-is-refused"]],
    ["evidence-field", ["ask-more-of-the-run-you-already-have", "read-a-run-back", "decisions-memory-and-consumers", "five-ways-in-no-required-pipeline", "bring-the-tools-you-already-trust", "read-the-mechanism-when-you-need-it"]],
  ] as const) {
    const source = productDocument(slug)!;
    const markup = renderToStaticMarkup(<MarkdownDocument source={source.source} sourcePath={source.sourcePath} />);
    const document = new JSDOM(markup).window.document;
    for (const id of ids) {
      const marker = document.getElementById(id);
      expect(marker, `${slug}#${id}`).not.toBeNull();
      expect(marker?.hasAttribute("href"), `${slug}#${id} is a marker`).toBe(false);
    }
  }
});

it("preserves the id and destination of a linked anchor", () => {
  const source = '# Test\n\nLead.\n\n<a id="linked" href="tests.md">Tests</a>';
  const document = new JSDOM(renderToStaticMarkup(<MarkdownDocument source={source} sourcePath="docs/README.md" />)).window.document;
  expect(document.getElementById("linked")?.getAttribute("href")).toBe("/docs/tests");
});
