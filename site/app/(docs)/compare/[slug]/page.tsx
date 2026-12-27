import { notFound } from "next/navigation";
import DocsPage from "../../../components/DocsPage";
import MarkdownDocument from "../../../components/MarkdownDocument";
import MarkdownLead from "../../../components/MarkdownLead";
import { COMPARE_DOCUMENTS, compareDocument } from "../../../content/compare-docs";
import { documentDescription, documentToc } from "../../../content/markdown-text";
import { pageMetadata } from "../../../metadata";

interface PageProps {
  readonly params: Promise<{ slug: string }>;
}

export const revalidate = 3600;
export const dynamicParams = false;

export function generateStaticParams() {
  return COMPARE_DOCUMENTS.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps) {
  const { slug } = await params;
  const document = compareDocument(slug);
  if (!document) return {};
  return pageMetadata(
    `/compare/${slug}`,
    document.title,
    documentDescription(document.source),
  );
}

export default async function Page({ params }: PageProps) {
  const { slug } = await params;
  const document = compareDocument(slug);
  if (!document) notFound();

  const { title, source, sourcePath } = document;
  return (
    <DocsPage
      current={`/compare/${slug}`}
      eyebrow="How other tools work"
      title={title}
      description={<MarkdownLead source={source} sourcePath={sourcePath} />}
      toc={documentToc(source)}
    >
      <MarkdownDocument source={source} sourcePath={sourcePath} />
    </DocsPage>
  );
}
