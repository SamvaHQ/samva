import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";

import { sendEmail } from "~/functions/send-email";

export const Route = createFileRoute("/")({
  component: Home,
});

function Home() {
  const send = useServerFn(sendEmail);
  const [status, setStatus] = useState<"idle" | "sending" | "accepted">("idle");
  const [error, setError] = useState<string | null>(null);

  return (
    <main className="page">
      <section className="intro">
        <p className="eyebrow">TanStack Start + Samva</p>
        <h1>Contact the team</h1>
        <p>Your enquiry goes to the team inbox. Include the email address we can use to reply.</p>
      </section>

      <form
        className="contact-form"
        onSubmit={async (event) => {
          event.preventDefault();
          const formElement = event.currentTarget;
          const form = new FormData(formElement);

          setStatus("sending");
          setError(null);

          try {
            await send({
              data: {
                email: String(form.get("email") ?? ""),
                subject: String(form.get("subject") ?? ""),
                message: String(form.get("message") ?? ""),
              },
            });
            setStatus("accepted");
            formElement.reset();
          } catch {
            setStatus("idle");
            setError("Unable to submit the enquiry. Check the fields and try again later.");
          }
        }}
      >
        <label>
          Your email
          <input name="email" maxLength={254} type="email" placeholder="ada@example.com" required />
        </label>

        <label>
          Subject
          <input name="subject" maxLength={160} placeholder="Welcome to Samva" required />
        </label>

        <label>
          Message
          <textarea
            name="message"
            maxLength={4000}
            placeholder="Thanks for trying the TanStack Start example."
            required
            rows={6}
          />
        </label>

        <button type="submit" disabled={status === "sending"}>
          {status === "sending" ? "Sending..." : "Send enquiry"}
        </button>

        {error ? (
          <p className="form-message error" role="alert">
            {error}
          </p>
        ) : null}
        {status === "accepted" ? (
          <p className="form-message success" role="status">
            Message accepted by Samva.
          </p>
        ) : null}
      </form>
    </main>
  );
}
