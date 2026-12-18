import { notFound } from "next/navigation";
import DocsPage from "../../../components/DocsPage";
import DocumentFigure from "../../../components/DocumentFigure";
import { BLOG_SECTION_FIGURES } from "../../../components/blog/growth-figures";
import MarkdownDocument from "../../../components/MarkdownDocument";
import MarkdownLead from "../../../components/MarkdownLead";
import { documentDescription, documentToc } from "../../../content/markdown-text";
import { BLOG_DOCUMENTS, blogDocument } from "../../../content/blog-docs";
import { pageMetadata } from "../../../metadata";

interface PageProps {
  readonly params: Promise<{ slug: string }>;
}

export const revalidate = 3600;
export const dynamicParams = false;

export function generateStaticParams() {
  return BLOG_DOCUMENTS.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps) {
  const { slug } = await params;
  const document = blogDocument(slug);
  if (!document) return {};
  return pageMetadata(
    `/blog/${slug}`,
    document.title,
    documentDescription(document.source),
  );
}

export default async function Page({ params }: PageProps) {
  const { slug } = await params;
  const document = blogDocument(slug);
  if (!document) notFound();

  const { title, source, sourcePath } = document;
  return (
    <DocsPage
      current={`/blog/${slug}`}
      eyebrow="Engineering blog"
      title={title}
      description={<MarkdownLead source={source} sourcePath={sourcePath} />}
      toc={documentToc(source)}
    >
      <DocumentFigure slug={slug} />
      <MarkdownDocument source={source} sourcePath={sourcePath} sectionFigures={BLOG_SECTION_FIGURES[slug]} />
    </DocsPage>
  );
}
