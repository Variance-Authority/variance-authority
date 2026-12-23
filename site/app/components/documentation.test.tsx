// @vitest-environment jsdom
import { act, type AnchorHTMLAttributes } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";
import { routedDocument } from "../content/routed-docs";
import { documentationIndex, navigationItem, NAVIGATION } from "../navigation";
import DocsPage from "./DocsPage";
import DocumentationIndex from "./DocumentationIndex";
import MarkdownDocument from "./MarkdownDocument";
import AllPages from "../(docs)/docs/all/page";
import { DocsSidebar, DocsMobileNavigation } from "./DocsNavigation";

const route = vi.hoisted(() => ({ pathname: "/docs" }));
vi.mock("next/navigation", () => ({ usePathname: () => route.pathname }));
vi.mock("next/link", () => ({
  default: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} />,
}));
// The Markdown renderer and the diagrams are the site's own install, not the
// root's; the attribute these cases read is on the element around them.
vi.mock("react-markdown", () => ({ default: ({ children }: { children: string }) => <>{children}</> }));
vi.mock("rehype-raw", () => ({ default: () => undefined }));
vi.mock("remark-gfm", () => ({ default: () => undefined }));
vi.mock("./MermaidDiagram", () => ({ default: () => null }));

const documentOf = (markup: string) => new JSDOM(markup).window.document;

it("keeps article typography on article bodies", () => {
  const document = documentOf(renderToStaticMarkup(
    <DocsPage current="/docs/tests" title="Tests" description="Description" eyebrow="Theory" toc={[]}>
      <p data-article-body>Article body</p>
    </DocsPage>,
  ));
  expect(document.querySelector("[data-article-body]")?.closest(".docs-content")).not.toBeNull();
});

describe("documentation index presentation", () => {
  it.each(["theory", "reference", "comparisons", "all"])("keeps %s index rows outside article typography", (name) => {
    const document = documentOf(renderToStaticMarkup(
      <DocumentationIndex index={documentationIndex(`/docs/${name}`)!} />,
    ));
    const title = document.querySelector("article section h2");
    const row = document.querySelector("article section li");
    expect(title).not.toBeNull();
    expect(row).not.toBeNull();
    expect(Boolean(title?.closest(".docs-content"))).toBe(false);
    expect(Boolean(row?.closest(".docs-content"))).toBe(false);
    expect(Boolean(row?.querySelector("p")?.closest(".docs-content"))).toBe(false);
  });
});

it("labels every all-pages entry by its primary purpose without changing its links or headings", () => {
  const index = documentationIndex("/docs/all")!;
  const items = index.sections.flatMap(({ items }) => items);
  const document = documentOf(renderToStaticMarkup(<DocumentationIndex index={index} />));
  const rows = [...document.querySelectorAll("article section li a")];
  expect(rows.map((row) => row.getAttribute("href"))).toEqual(items.map((item) => `${item.href}${item.fragment ?? ""}`));
  expect(new Set(rows.map((row) => row.getAttribute("href"))).size).toBe(rows.length);
  expect([...document.querySelectorAll("article section h2")].map((heading) => heading.id)).toEqual([
    "tutorials", "golden-paths", "theory--testing-and-dependencies", "theory--changes-and-evidence",
    "code-exploration--orient-in-a-codebase", "code-exploration--review-a-package",
    "your-test-suite--test-coverage-and-scope", "your-test-suite--your-test-runner",
    "your-test-suite--run-less-of-the-suite", "your-test-suite--make-one-test-cost-less",
    "visual-review-integrations", "investigate-a-run--understand-an-execution",
    "investigate-a-run--understand-an-interface", "investigate-a-run--explain-a-change",
    "investigate-a-run--keep-comparisons-reliable", "investigate-a-run--compose-an-observation",
    "investigate-a-run--decide-and-retain", "investigate-a-run--adopt-visual-review", "agents",
    "comparisons--tool-comparisons", "case-studies--test-selection-case-studies",
    "reference--commands-and-inputs",
    "reference--source-and-execution-records", "reference--supported-inputs-and-integrations",
    "reference--ui-and-runtime-evidence", "reference--system-and-package-contracts",
  ]);
  const purposes = new Map(rows.map((row) => [row.getAttribute("href"), row.querySelector("small")?.textContent]));
  for (const [href, purpose] of purposes) {
    expect(["Tutorial", "How-to", "Reference", "Explanation", "Index"], href ?? "").toContain(purpose);
  }
  expect(purposes.get("/docs/tutorial-source")).toBe("Tutorial");
  expect(purposes.get("/docs/how-to-choose-tests")).toBe("How-to");
  expect(purposes.get("/docs/source-index")).toBe("Reference");
  expect(purposes.get("/docs/on-testing")).toBe("Explanation");
  expect(purposes.get("/docs/changes-before-and-beyond")).toBe("Explanation");
  expect(purposes.get("/docs/tutorials")).toBe("Index");
  expect(purposes.get("/reference/packages")).toBe("Index");
  expect(purposes.get("/agents/cli")).toBe("Reference");
  expect(purposes.get("/docs/cache")).toBe("Explanation");
  expect(purposes.get("/docs/distance")).toBe("How-to");
  expect(purposes.get("/docs/test-stories")).toBe("How-to");
  expect(purposes.get("/docs/understand-execution")).toBe("Explanation");
  expect(purposes.get("/docs/vitest")).toBe("Reference");
});

it("groups reference lookups by the answer a reader needs", () => {
  const sections = documentationIndex("/docs/reference")!.sections;
  expect(sections.map(({ label }) => label)).toEqual([
    "Commands and inputs", "Supported inputs and integrations", "Source and execution records",
    "UI and runtime evidence", "System and package contracts",
  ]);
  const links = (label: string) => sections.find((section) => section.label === label)!.items.map(({ href }) => href);
  expect(links("Commands and inputs")).toContain("/agents/live-run");
  expect(links("Commands and inputs")).toContain("/docs/cli-reference");
  expect(links("Supported inputs and integrations")).toContain("/docs/supported-frameworks");
  expect(links("Supported inputs and integrations")).toContain("/docs/polyglot");
  expect(links("UI and runtime evidence")).toContain("/docs/information");
  expect(links("System and package contracts")).toContain("/docs/tribunal-reference");
  const rendered = documentOf(renderToStaticMarkup(<DocumentationIndex index={documentationIndex("/docs/reference")!} />));
  expect(rendered.querySelector('a[href="/docs/supported-frameworks#what-each-runner-does"]')).not.toBeNull();
  expect(rendered.querySelector('a[href="/docs/source#limits"]')).not.toBeNull();
  expect(rendered.querySelector('a[href="/docs/information#verdicts"]')).not.toBeNull();
  expect(rendered.querySelector("#system-and-package-contracts")).not.toBeNull();

  const listed = sections.flatMap(({ items }) => items.map(({ href }) => href));
  const canonical = NAVIGATION.find(({ label }) => label === "Reference")!.items;
  for (const item of canonical) expect(listed.filter((href) => href === item.href)).toHaveLength(1);
  for (const href of listed) expect(navigationItem(href), href).toBeDefined();

  const all = documentationIndex("/docs/all")!.sections.flatMap(({ items }) => items.map(({ href }) => href));
  expect(new Set(all).size).toBe(all.length);
});

it("includes a new canonical reference group without a second list", () => {
  const item = NAVIGATION.find(({ label }) => label === "Reference")!.items
    .find(({ href }) => href === "/docs/source-index")! as { cluster: string };
  const original = item.cluster;
  try {
    item.cluster = "Another reference group";
    const group = documentationIndex("/docs/reference")!.sections
      .find(({ label }) => label === "Another reference group");
    expect(group?.items.map(({ href }) => href) ?? []).toContain("/docs/source-index");
  } finally {
    item.cluster = original;
  }
});

describe("what a page says it showed", () => {
  // A recorded page run reads `data-variance-reads` and keeps each file as one
  // the page showed, so an edit to it photographs the pages that show it.
  it("names the document a page's body is read from", () => {
    const document = documentOf(renderToStaticMarkup(
      <MarkdownDocument source={"# Tests\n\nLead.\n\nBody."} sourcePath="docs/tests.md" />,
    ));
    expect(document.querySelector(".doc-copy")?.getAttribute("data-variance-reads")).toBe("docs/tests.md");
  });

  // The site's run photographs the catalog and component pages; a page that
  // renders a markdown document whole leaves the run by saying so, and so does
  // the list of every page, which grows with the docs and repeats their openings.
  it("excludes a markdown document and the list of every page from the photographed pages, and keeps a catalog page in", () => {
    const prose = documentOf(renderToStaticMarkup(
      <MarkdownDocument source={"# Tests\n\nLead.\n\nBody."} sourcePath="docs/tests.md" />,
    ));
    const all = documentOf(renderToStaticMarkup(<AllPages />));
    const catalog = documentOf(renderToStaticMarkup(
      <DocumentationIndex index={documentationIndex("/docs/theory")!} />,
    ));
    expect(prose.querySelector("[data-variance-exclude]")?.getAttribute("data-variance-exclude")).toMatch(/markdown/);
    expect(all.querySelector("[data-variance-exclude]")?.getAttribute("data-variance-exclude")).toMatch(/every page/);
    expect(catalog.querySelector("[data-variance-exclude]")).toBeNull();
  });

  it("names each document whose opening an index row shows, and none whose caption the catalogue holds", () => {
    const index = documentationIndex("/docs/all")!;
    const document = documentOf(renderToStaticMarkup(<DocumentationIndex index={index} />));
    const rows = [...document.querySelectorAll("article section li")];
    const items = index.sections.flatMap(({ items }) => items);
    expect(rows).toHaveLength(items.length);
    const named = items.map((item, row) => [
      item.href,
      rows[row]!.querySelector("p")?.getAttribute("data-variance-reads") ?? undefined,
    ]);
    const expected = items.map((item) => [
      item.href,
      item.description === undefined ? routedDocument(item.href)?.sourcePath : undefined,
    ]);
    expect(named).toEqual(expected);
    expect(named.some(([, path]) => path !== undefined)).toBe(true);
    expect(named.some(([href, path]) => path === undefined && items.find((item) => item.href === href)?.description !== undefined)).toBe(true);
  });
});

it.each([["desktop", DocsSidebar], ["mobile", DocsMobileNavigation]] as const)("%s offers learning, tasks, reference and explanation from the documentation home", (_, Component) => {
  route.pathname = "/docs";
  const document = documentOf(renderToStaticMarkup(<Component />));
  const navigation = document.querySelector('nav[aria-label="Documentation"]')!;
  const primary = [...navigation.querySelectorAll(":scope > ul a")].map((link) => link.getAttribute("href"));
  expect(primary.slice(0, 5)).toEqual([
    "/docs", "/docs/tutorials", "/docs/how-to", "/docs/reference", "/docs/theory",
  ]);
  expect(primary).toContain("/start");
  expect(primary).toContain("/agents");

  route.pathname = "/docs/how-to";
  const tasks = documentOf(renderToStaticMarkup(<Component />));
  expect(tasks.querySelector('nav[aria-label="Documentation"] a[href="/docs/test-an-edit"]')).not.toBeNull();
  expect(tasks.querySelector('nav[aria-label="Documentation"] a[href="/docs/flakiness"]')).not.toBeNull();
});

describe("complete secondary navigation", () => {
  it.each(["/docs/theory", "/docs/tests", "/docs/reasoning"])("shows all theory groups at %s", (path) => {
    route.pathname = path;
    for (const component of [<DocsSidebar />, <DocsMobileNavigation />]) {
      const document = documentOf(renderToStaticMarkup(component));
      const navigation = document.querySelector('nav[aria-label="Documentation"]')!;
      expect(navigation.querySelector('a[href="/docs/on-testing"]')).not.toBeNull();
      expect(navigation.querySelector('a[href="/docs/reasoning"]')).not.toBeNull();
      expect(navigation.querySelector('a[href="/docs/changes-before-and-beyond"]')).not.toBeNull();
      const theory = navigation.querySelector('a[href="/docs/theory"]')!;
      expect(theory.className).toContain("border-orange");
    }
  });

  it("shows all reference groups on the index and a format page", () => {
    for (const path of ["/docs/reference", "/docs/source-index"]) {
      route.pathname = path;
      const document = documentOf(renderToStaticMarkup(<DocsSidebar />));
      expect(document.querySelector('nav[aria-label="Documentation"] a[href="/docs/framework-reference"]')).not.toBeNull();
      expect(document.querySelector('nav[aria-label="Documentation"] a[href="/reference/packages"]')).not.toBeNull();
    }
  });
});


it.each([["desktop", DocsSidebar], ["mobile", DocsMobileNavigation]] as const)("%s keeps the selected section for a cross-listed page", async (_, Component) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    route.pathname = "/docs/theory";
    await act(() => root.render(<Component />));
    route.pathname = "/docs/changes-before-and-beyond";
    await act(() => root.render(<Component />));
    expect(container.querySelector('a[href="/docs/theory"]')?.className).toContain("border-orange");
    expect(container.querySelector('a[href="/docs/on-testing"]')).not.toBeNull();
    expect(container.querySelector('a[href="/docs/reasoning"]')).not.toBeNull();

    route.pathname = "/docs/test-an-edit";
    await act(() => root.render(<Component />));
    expect(container.querySelector('a[href="/docs/how-to"]')?.className).toContain("border-orange");
    expect(container.querySelector('a[href="/docs/flakiness"]')).not.toBeNull();
  } finally {
    await act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
