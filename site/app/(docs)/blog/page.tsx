import DocsPage from "../../components/DocsPage";
import MarkdownDocument from "../../components/MarkdownDocument";
import MarkdownLead from "../../components/MarkdownLead";
import {
  documentDescription,
  documentTitle,
  documentToc,
} from "../../content/markdown-text";
import { BLOG_INDEX } from "../../content/blog-docs";
import { pageMetadata } from "../../metadata";

export const revalidate = 3600;

const { source, sourcePath } = BLOG_INDEX;
const title = documentTitle(source);

export const metadata = pageMetadata("/blog", title, documentDescription(source));

export default function Page() {
  return (
    <DocsPage
      current="/blog"
      eyebrow="Engineering blog"
      title={title}
      description={<MarkdownLead source={source} sourcePath={sourcePath} />}
      toc={documentToc(source)}
    >
      <MarkdownDocument source={source} sourcePath={sourcePath} />
    </DocsPage>
  );
}
