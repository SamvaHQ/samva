import { samva } from "./samva";

interface Contact {
  email: string;
  message: string;
  name: string;
}

export const validContact = ({ email, message, name }: Contact) =>
  email.length <= 254 &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
  message.length > 0 &&
  message.length <= 4000 &&
  name.length <= 100;

export async function submitContact({ email, message, name }: Contact) {
  const inbox = process.env.CONTACT_TO;
  const from = process.env.SAMVA_FROM;
  if (!inbox || !from) throw new Error("Configure CONTACT_TO and SAMVA_FROM");
  // Keep unverified visitor fields in the text part, never in the envelope or headers.
  return samva.messages.send({
    from: { email: from },
    to: [{ email: inbox }],
    channel: "email",
    email: {
      subject: "New website enquiry",
      text: `Contact: ${name || "Visitor"}\nEmail: ${email}\n\n${message}`,
    },
  });
}
