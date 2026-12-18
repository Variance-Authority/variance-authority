import { isValidElement, type ReactNode } from "react";
import rehypeRaw from "rehype-raw";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Element, ElementContent, Root, RootContent } from "hast";
import { siteHref, splitTarget } from "../content/markdown-links";
import { headingId, withoutDocumentTitle } from "../content/markdown-text";
import { GITHUB } from "../links";
import { reads } from "../content/reads";
import MermaidDiagram from "./MermaidDiagram";

function textOf(value: ReactNode): string {
  if (typeof value === "string" || typeof value === "number") {
    return String(value);
  }
  if (Array.isArray(value)) return value.map(textOf).join("");
  if (value && typeof value === "object" && "props" in value) {
    return textOf((value as { props: { children?: ReactNode } }).props.children);
  }
  return "";
}

function wordsFromSlug(slug: string): string {
  const words = slug.replace(/\.md$/, "").replace(/[-_]+/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function siteLinkLabel(href: string, children: ReactNode): ReactNode {
  const label = textOf(children).trim();
  const { path } = splitTarget(href);

  if (/^[a-z0-9-]+\.md$/i.test(label)) {
    return label.toLowerCase() === "readme.md"
      ? "Overview"
      : wordsFromSlug(label);
  }

  const adr = /(?:^|\/)\d{4}-(.+)\.md$/.exec(path);
  if (/^ADR-\d+$/i.test(label) && adr) return wordsFromSlug(adr[1]!);

  const journal = /(?:^|\/)\d{4}-(.+)\.md$/.exec(path);
  if (/^journal \d+$/i.test(label) && journal) {
    return wordsFromSlug(journal[1]!);
  }

  const source = /(?:^|\/)([^/]+)\.(?:[cm]?[jt]sx?)$/.exec(label);
  if (source) {
    const name = source[1]!.replace(/\.(?:test|spec)$/, "");
    return `${wordsFromSlug(name)} ${/\.(?:test|spec)\./.test(label) ? "measurement" : "source"}`;
  }

  return children;
}

/**
 * Every heading level carries its id. A document links to a heading at any
 * depth, as it may on GitHub, and a link to one without an id leads nowhere.
 */
const HEADINGS = ["h1", "h2", "h3", "h4", "h5", "h6"] as const;

const FIGURE = /^\s*figure:\s*([a-z0-9-]+)\s*$/;

/**
 * A comment `<!-- figure: <name> -->` in the markdown marks where a figure
 * goes: GitHub shows nothing there, and the site draws the named figure.
 */
function placeFigures() {
  const place = (node: Root | Element) => {
    node.children = node.children.map((child: RootContent) => {
      const name = child.type === "comment" ? FIGURE.exec(child.value)?.[1] : undefined;
      if (name) {
        return { type: "element", tagName: "figure-slot", properties: { name }, children: [] } as ElementContent;
      }
      if (child.type === "element") place(child);
      return child;
    }) as typeof node.children;
  };
  return (tree: Root) => place(tree);
}

function CodeBlock({ children }: { children: ReactNode }) {
  if (
    isValidElement<{ className?: string; children?: ReactNode }>(children) &&
    children.props.className === "language-mermaid"
  ) {
    return (
      <MermaidDiagram
        source={textOf(children.props.children).replace(/\n$/, "")}
      />
    );
  }

  return <pre tabIndex={0}>{children}</pre>;
}

export default function MarkdownDocument({
  source,
  sourcePath,
  sectionFigures = {},
  figures = {},
}: {
  source: string;
  sourcePath: string;
  sectionFigures?: Readonly<Record<string, ReactNode>>;
  figures?: Readonly<Record<string, ReactNode>>;
}) {
  const blocks = withoutDocumentTitle(source).split(/\n\s*\n/);
  const lead = blocks.findIndex(
    (block) => !/^(?:#|\||```|<|---)/.test(block.trim()),
  );
  if (lead >= 0) blocks.splice(lead, 1);
  const body = blocks.join("\n\n");

  return (
    <div
      className="doc-copy"
      {...reads(sourcePath)}
      data-variance-exclude="a markdown document: its change is reviewed as text, not as pixels"
    >
      <Markdown
        rehypePlugins={[rehypeRaw, placeFigures]}
        remarkPlugins={[remarkGfm]}
        components={{
          ...Object.fromEntries(
            HEADINGS.map((Heading) => [
              Heading,
              ({ children }: { children?: ReactNode }) => {
                const id = headingId(textOf(children));
                return (
                  <>
                    <Heading id={id}>{children}</Heading>
                    {sectionFigures[id]}
                  </>
                );
              },
            ]),
          ),
          a: ({ href, id, children, className }) => (
            <a id={id} href={href === undefined ? undefined : siteHref(href, sourcePath)} className={className}>
              {siteLinkLabel(href ?? "", children)}
            </a>
          ),
          table: ({ children }) => (
            <div className="doc-table-wrap">
              <table>{children}</table>
            </div>
          ),
          pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
          ...({ "figure-slot": ({ name }: { name: string }) => figures[name] ?? null } as object),
        }}
      >
        {body}
      </Markdown>
      <p className="doc-source-link">
        <a href={`${GITHUB}/blob/main/${sourcePath}`}>View source on GitHub ↗</a>
      </p>
    </div>
  );
}
