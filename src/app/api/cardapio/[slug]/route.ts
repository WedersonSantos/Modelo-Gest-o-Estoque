import { errorResponse } from "@/shared/lib/errors";
import { getPublicMenuBySlug } from "@/modules/menu-public/menu-public.service";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const menu = await getPublicMenuBySlug(slug);
    return Response.json(menu);
  } catch (e) {
    return errorResponse(e);
  }
}
