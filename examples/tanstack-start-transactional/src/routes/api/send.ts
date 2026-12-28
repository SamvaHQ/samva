import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { getSamva } from "~/lib/samva";

const sendRouteInput = z
  .object({
    to: z.string().email(),
    subject: z
      .string()
      .trim()
      .min(1)
      .max(160)
      .regex(/^[^\r\n]+$/),
    html: z.string().min(1).optional(),
    text: z.string().min(1).optional(),
  })
  .refine((value) => value.html || value.text, {
    message: "html or text is required",
  });

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

export const Route = createFileRoute("/api/send")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const sendToken = process.env.SAMVA_SEND_TOKEN;
        const inbox = process.env.CONTACT_TO;
        const from = process.env.SAMVA_FROM;
        if (!sendToken || !inbox || !from) {
          return Response.json({ error: "Send endpoint is not configured" }, { status: 503 });
        }

        if (request.headers.get("authorization") !== `Bearer ${sendToken}`) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }

        const payload = await request.json().catch(() => null);
        const parsed = sendRouteInput.safeParse(payload);
        if (!parsed.success) {
          return Response.json({ error: "Invalid send payload" }, { status: 400 });
        }

        const body = parsed.data;
        if (body.to !== inbox)
          return Response.json({ error: "Recipient not allowed" }, { status: 403 });
        const text = body.text;
        const html =
          body.html ?? (text ? `<p>${escapeHtml(text).replaceAll("\n", "<br />")}</p>` : undefined);
        try {
          const samva = getSamva();

          await samva.messages.send({
            from: { email: from },
            to: [{ email: inbox }],
            channel: "email",
            email: {
              subject: body.subject,
              ...(html ? { html } : {}),
              ...(text ? { text } : {}),
            },
          });

          return Response.json({ ok: true });
        } catch {
          return Response.json({ error: "Send failed" }, { status: 502 });
        }
      },
    },
  },
});
