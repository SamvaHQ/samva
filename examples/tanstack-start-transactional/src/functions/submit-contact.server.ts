import { getSamva } from "~/lib/samva";

// A per-instance burst limit for the demo. Use a shared rate limit in production.
let nextSubmission = 0;

export async function submitContact(data: { email: string; subject: string; message: string }) {
  const from = process.env.SAMVA_FROM;
  const inbox = process.env.CONTACT_TO;
  if (!from || !inbox) throw new Error("Contact form not configured.");
  if (Date.now() < nextSubmission) throw new Error("Please wait a moment and try again.");
  nextSubmission = Date.now() + 10_000;
  await getSamva().messages.send({
    from: { email: from },
    to: [{ email: inbox }],
    channel: "email",
    email: {
      subject: "New website enquiry",
      text: `Website enquiry from ${data.email}\nTopic: ${data.subject}\n\n${data.message}`,
    },
  });
  return { ok: true };
}
