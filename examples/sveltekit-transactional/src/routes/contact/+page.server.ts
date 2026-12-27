import { CONTACT_TO, SAMVA_FROM } from "$app/env/private";
import { fail } from "@sveltejs/kit";

import { buildContactEmail } from "#lib/contact-email";
import { getSamva } from "#lib/server/samva";

import type { Actions } from "./$types";

const getField = (formData: FormData, field: string): string =>
  String(formData.get(field) ?? "").trim();

const isEmail = (value: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

// A per-instance burst limit for the demo. Use a shared rate limit in production.
let nextSubmission = 0;

export const actions = {
  default: async ({ request }) => {
    const formData = await request.formData();
    const name = getField(formData, "name");
    const email = getField(formData, "email");
    const message = getField(formData, "message");
    const values = { name, email, message };

    if (
      !isEmail(email) ||
      email.length > 254 ||
      name.length > 100 ||
      !message ||
      message.length > 4000
    ) {
      return fail(400, {
        error: "Check your email and enter a message of up to 4,000 characters.",
        values,
      });
    }

    if (!CONTACT_TO || !SAMVA_FROM)
      return fail(503, { error: "Contact form not configured.", values });
    if (Date.now() < nextSubmission)
      return fail(429, { error: "Please wait a moment and try again.", values });
    nextSubmission = Date.now() + 10_000;
    try {
      await getSamva().messages.send({
        from: { email: SAMVA_FROM },
        to: [{ email: CONTACT_TO }],
        channel: "email",
        email: buildContactEmail(values),
      });
    } catch {
      return fail(502, { error: "Unable to submit the enquiry. Try again later.", values });
    }

    return { success: true };
  },
} satisfies Actions;
