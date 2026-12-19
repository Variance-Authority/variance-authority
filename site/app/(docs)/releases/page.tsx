import DocsPage from "../../components/DocsPage";
import MarkdownDocument from "../../components/MarkdownDocument";
import MarkdownLead from "../../components/MarkdownLead";
import {
  documentDescription,
  documentTitle,
  documentToc,
} from "../../content/markdown-text";
import { RELEASE_INDEX } from "../../content/release-docs";
import { pageMetadata } from "../../metadata";

export const revalidate = 3600;

const { source, sourcePath } = RELEASE_INDEX;
const title = documentTitle(source);

export const metadata = pageMetadata("/releases", title, documentDescription(source));

export default function Page() {
  return (
    <DocsPage
      current="/releases"
      eyebrow="What you can do now"
      title={title}
      description={<MarkdownLead source={source} sourcePath={sourcePath} />}
      toc={documentToc(source)}
    >
      <MarkdownDocument source={source} sourcePath={sourcePath} />
    </DocsPage>
  );
}
