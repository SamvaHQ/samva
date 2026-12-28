import { render, toPlainText } from "react-email";
import { createClient } from "samva";

import VerifyEmail from "../emails/verify-email";

const apiKey = process.env.SAMVA_API_KEY;
if (!apiKey) {
  throw new Error("SAMVA_API_KEY is not set. Copy .env.example to .env and add your key.");
}

const from = process.env.SAMVA_FROM?.trim();
const to = process.env.TEST_RECIPIENT?.trim();
if (!from || !to) throw new Error("Set SAMVA_FROM and TEST_RECIPIENT before sending");
const samva = createClient({ apiKey });

// Render the template once, then derive a plain-text fallback from the HTML.
const html = await render(
  <VerifyEmail url="https://app.example.com/verify?token=abc123" name="Ada" />,
);
const text = toPlainText(html);

const message = await samva.messages.send({
  from: { email: from },
  to: [{ email: to }],
  mailboxHistory: { visibility: "off" },
  channel: "email",
  email: { subject: "Verify your email", html, text, tracking: { opens: false, clicks: false } },
});

console.log("Message accepted", message.id);
