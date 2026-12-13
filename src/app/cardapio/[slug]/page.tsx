import { notFound } from "next/navigation";
import { getPublicMenuBySlug } from "@/modules/menu-public/menu-public.service";
import { DomainError } from "@/shared/lib/errors";
import { PublicMenuView } from "./public-menu-view";

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const menu = await getPublicMenuBySlug(slug).catch((error: unknown) => {
    if (error instanceof DomainError && error.status === 404) notFound();
    throw error;
  });
  if (!menu) notFound();
  return <PublicMenuView menu={menu} />;
}
