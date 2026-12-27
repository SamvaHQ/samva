import { SAMVA_SEND_TOKEN, SAMVA_FROM, CONTACT_TO } from "$app/env/private";
import { error, json } from "@sveltejs/kit";

import { getSamva } from "#lib/server/samva";

import type { RequestHandler } from "./$types";

interface SendRequestBody {
  readonly to?: unknown;
  readonly subject?: unknown;
  readonly message?: unknown;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const readString = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

const isEmail = (value: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

export const POST: RequestHandler = async ({ request }) => {
  const sendToken = SAMVA_SEND_TOKEN;
  if (!sendToken || !CONTACT_TO || !SAMVA_FROM) {
    error(503, "Send endpoint not configured.");
  }

  if (request.headers.get("authorization") !== `Bearer ${sendToken}`) {
    error(401, "Unauthorized.");
  }

  const body: unknown = await request.json().catch(() => null);
  if (!isRecord(body)) {
    error(400, "Expected a JSON object.");
  }

  const { to, subject, message } = body as SendRequestBody;
  const recipientEmail = readString(to);
  const emailSubject = readString(subject);
  const text = readString(message);

  if (
    !isEmail(recipientEmail) ||
    !emailSubject ||
    /[\r\n]/.test(emailSubject) ||
    emailSubject.length > 160 ||
    !text ||
    text.length > 4000
  ) {
    error(400, "to, subject, and message are required.");
  }

  if (recipientEmail !== CONTACT_TO) error(403, "Recipient not allowed.");

  try {
    await getSamva().messages.send({
      from: { email: SAMVA_FROM },
      to: [{ email: CONTACT_TO }],
      channel: "email",
      email: { subject: emailSubject, text },
    });
  } catch {
    error(502, "Send failed.");
  }

  return json({ ok: true });
};
