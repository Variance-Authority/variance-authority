import { notFound } from "next/navigation";
import DocsPage from "../../../components/DocsPage";
import MarkdownDocument from "../../../components/MarkdownDocument";
import MarkdownLead from "../../../components/MarkdownLead";
import { documentDescription, documentToc } from "../../../content/markdown-text";
import { RELEASE_DOCUMENTS, releaseDocument } from "../../../content/release-docs";
import { pageMetadata } from "../../../metadata";

interface PageProps {
  readonly params: Promise<{ version: string }>;
}

export const revalidate = 3600;
export const dynamicParams = false;

export function generateStaticParams() {
  return RELEASE_DOCUMENTS.map(({ version }) => ({ version }));
}

export async function generateMetadata({ params }: PageProps) {
  const { version } = await params;
  const document = releaseDocument(version);
  if (!document) return {};
  return pageMetadata(
    `/releases/${version}`,
    document.title,
    documentDescription(document.source),
  );
}

export default async function Page({ params }: PageProps) {
  const { version } = await params;
  const document = releaseDocument(version);
  if (!document) notFound();

  const { title, source, sourcePath } = document;
  return (
    <DocsPage
      current={`/releases/${version}`}
      eyebrow="Release"
      title={title}
      description={<MarkdownLead source={source} sourcePath={sourcePath} />}
      toc={documentToc(source)}
    >
      <MarkdownDocument source={source} sourcePath={sourcePath} />
    </DocsPage>
  );
}
