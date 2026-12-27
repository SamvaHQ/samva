import { verifyWebhook } from "@clerk/nextjs/webhooks";
import { render, toPlainText } from "@react-email/render";
import type { NextRequest } from "next/server";

import WelcomeEmail from "../../../../emails/welcome";
import { samva } from "../../../../lib/samva";

export const runtime = "edge";

export async function POST(request: NextRequest) {
  const signingSecret = process.env.CLERK_WEBHOOK_SIGNING_SECRET;
  if (!signingSecret) return new Response("Webhook not configured", { status: 503 });

  let event: Awaited<ReturnType<typeof verifyWebhook>>;
  try {
    event = await verifyWebhook(request, { signingSecret });
  } catch {
    return new Response("Verification failed", { status: 400 });
  }

  const eventId = request.headers.get("svix-id")?.trim();
  if (!eventId) return new Response("Missing event ID", { status: 400 });
  if (event.type !== "user.created" && event.type !== "email.created")
    return new Response(null, { status: 204 });
  if (
    event.type === "email.created" &&
    (event.data.delivered_by_clerk || event.data.suppression_reason)
  ) {
    return new Response(null, { status: 204 });
  }

  const from = process.env.SAMVA_FROM?.trim();
  if (!from) return new Response("Sender unavailable", { status: 503 });

  try {
    if (event.type === "user.created") {
      const email = event.data.email_addresses.find(
        (address) => address.id === event.data.primary_email_address_id,
      )?.email_address;
      if (!email?.trim()) return new Response("Missing primary email", { status: 422 });

      const html = await render(
        WelcomeEmail(event.data.first_name ? { firstName: event.data.first_name } : {}),
      );
      const receipt = await samva.messages.send(
        {
          from: { email: from },
          to: [{ email }],
          channel: "email",
          email: { subject: "Welcome", html, text: toPlainText(html) },
        },
        { idempotencyKey: `clerk-welcome-${eventId}` },
      );
      if (!receipt?.id) throw new Error("Missing receipt");
    } else if (event.type === "email.created") {
      const { delivered_by_clerk, to_email_address: to, subject, body, body_plain } = event.data;
      if (
        delivered_by_clerk !== false ||
        !to?.trim() ||
        !subject?.trim() ||
        (!body?.trim() && !body_plain?.trim())
      ) {
        return new Response("Incomplete notification", { status: 422 });
      }
      const receipt = await samva.messages.send(
        {
          from: { email: from },
          to: [{ email: to }],
          channel: "email",
          mailboxHistory: { visibility: "off" },
          email: {
            subject,
            html: body || undefined,
            text: body_plain || undefined,
            tracking: { opens: false, clicks: false },
          },
        },
        { idempotencyKey: `clerk-auth-${eventId}` },
      );
      if (!receipt?.id) throw new Error("Missing receipt");
    }
  } catch {
    // Provider errors can contain the rendered message, including a single-use link.
    return new Response("Handoff failed", { status: 502 });
  }

  return new Response(null, { status: 204 });
}
