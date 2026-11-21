import { assertSameOrigin, login } from "@/shared/lib/auth";
import { errorResponse } from "@/shared/lib/errors";
import { AUTH_BODY_LIMIT, readJsonBody } from "@/shared/lib/request-body";

export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await login(await readJsonBody(request, AUTH_BODY_LIMIT));
    return Response.json({ ok: true });
  } catch (error) { return errorResponse(error); }
}
