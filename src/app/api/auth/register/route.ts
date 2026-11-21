import { assertSameOrigin, register } from "@/shared/lib/auth";
import { errorResponse } from "@/shared/lib/errors";
import { AUTH_BODY_LIMIT, readJsonBody } from "@/shared/lib/request-body";

export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await register(await readJsonBody(request, AUTH_BODY_LIMIT));
    return Response.json({ ok: true }, { status: 201 });
  } catch (error) { return errorResponse(error); }
}
