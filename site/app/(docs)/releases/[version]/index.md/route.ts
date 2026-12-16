import { markdownResponse } from "../../../../content/markdown-route";
import { RELEASE_DOCUMENTS } from "../../../../content/release-docs";

interface RouteProps {
  readonly params: Promise<{ version: string }>;
}

export const revalidate = 3600;
export const dynamicParams = false;

export function generateStaticParams() {
  return RELEASE_DOCUMENTS.map(({ version }) => ({ version }));
}

export async function GET(_request: Request, { params }: RouteProps) {
  const { version } = await params;
  return markdownResponse(`/releases/${version}`);
}
