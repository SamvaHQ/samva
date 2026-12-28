import { submitContact, validContact } from "../../../lib/contact-email";

export const runtime = "edge";

export async function POST(request: Request) {
  const token = process.env.SAMVA_SEND_TOKEN;
  if (!token) return Response.json({ error: "Send endpoint not configured" }, { status: 503 });
  if (request.headers.get("authorization") !== `Bearer ${token}`)
    return Response.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  if (
    !body ||
    typeof body !== "object" ||
    Object.keys(body).some((key) => !["name", "email", "message"].includes(key)) ||
    typeof body.email !== "string" ||
    typeof body.message !== "string" ||
    (body.name !== undefined && typeof body.name !== "string")
  ) {
    return Response.json({ error: "Invalid contact fields" }, { status: 400 });
  }
  const contact = {
    name: body.name?.trim() ?? "",
    email: body.email.trim(),
    message: body.message.trim(),
  };
  if (!validContact(contact))
    return Response.json({ error: "Invalid contact fields" }, { status: 400 });

  try {
    const receipt = await submitContact(contact);
    return Response.json({ ok: true, id: receipt.id });
  } catch {
    return Response.json({ error: "Unable to accept the enquiry." }, { status: 502 });
  }
}
