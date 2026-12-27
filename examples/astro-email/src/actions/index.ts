import { ActionError, defineAction } from "astro:actions";

import { contactInput, sendContact } from "../lib/contact";

// A per-instance burst limit for the demo. Use a shared rate limit in production.
let nextSubmission = 0;

export const server = {
  send: defineAction({
    accept: "form",
    input: contactInput,
    handler: async (contact) => {
      if (Date.now() < nextSubmission) {
        throw new ActionError({
          code: "TOO_MANY_REQUESTS",
          message: "Please wait a moment and try again.",
        });
      }
      nextSubmission = Date.now() + 10_000;
      try {
        await sendContact(contact);
      } catch {
        throw new ActionError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Unable to submit the enquiry.",
        });
      }
      return { ok: true };
    },
  }),
};
