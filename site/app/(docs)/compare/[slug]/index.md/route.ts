import { markdownResponse } from "../../../../content/markdown-route";
import { COMPARE_DOCUMENTS } from "../../../../content/compare-docs";

interface RouteProps {
  readonly params: Promise<{ slug: string }>;
}

export const revalidate = 3600;
export const dynamicParams = false;

export function generateStaticParams() {
  return COMPARE_DOCUMENTS.map(({ slug }) => ({ slug }));
}

export async function GET(_request: Request, { params }: RouteProps) {
  const { slug } = await params;
  return markdownResponse(`/compare/${slug}`);
}
