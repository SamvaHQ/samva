import type { APIRoute } from "astro";
import { SAMVA_SEND_TOKEN } from "astro:env/server";

import { contactInput, sendContact } from "../../lib/contact";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  if (!SAMVA_SEND_TOKEN)
    return Response.json({ error: "Send endpoint not configured" }, { status: 503 });
  if (request.headers.get("authorization") !== `Bearer ${SAMVA_SEND_TOKEN}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = contactInput.strict().safeParse(body);
  if (!parsed.success) return Response.json({ error: "Invalid contact fields" }, { status: 400 });
  try {
    const receipt = await sendContact(parsed.data);
    return Response.json({ ok: true, id: receipt.id });
  } catch {
    return Response.json({ error: "Unable to accept the enquiry." }, { status: 502 });
  }
};
