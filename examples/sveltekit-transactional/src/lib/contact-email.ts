export interface ContactEmailInput {
  readonly name?: string;
  readonly email: string;
  readonly message: string;
}

export const escapeHtml = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

export function buildContactEmail({ name, email, message }: ContactEmailInput) {
  const text = `Contact: ${name || "Visitor"}\nEmail: ${email}\n\n${message}`;
  return {
    subject: "New website enquiry",
    text,
    html: `<p>${escapeHtml(text).replaceAll("\n", "<br />")}</p>`,
  };
}
