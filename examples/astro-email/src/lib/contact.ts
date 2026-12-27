import { z } from "astro/zod";
import { CONTACT_TO, SAMVA_FROM } from "astro:env/server";

import { escapeHtml } from "./html";
import { samva } from "./samva";

export const contactInput = z.object({
  email: z.email().max(254),
  subject: z.string().trim().min(1).max(160),
  message: z.string().trim().min(1).max(4000),
});

export async function sendContact(contact: z.infer<typeof contactInput>) {
  if (!CONTACT_TO || !SAMVA_FROM) throw new Error("Configure CONTACT_TO and SAMVA_FROM");
  const text = `Website enquiry from ${contact.email}\nTopic: ${contact.subject}\n\n${contact.message}`;
  return samva.messages.send({
    from: { email: SAMVA_FROM },
    to: [{ email: CONTACT_TO }],
    channel: "email",
    email: {
      subject: "New website enquiry",
      text,
      html: `<p>${escapeHtml(text).replaceAll("\n", "<br />")}</p>`,
    },
  });
}
