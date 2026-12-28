import Link from "next/link";

import { ContactForm } from "./contact-form";

export const runtime = "edge";

export default function ContactPage() {
  return (
    <main className="shell">
      <section className="panel narrow">
        <Link className="back" href="/">
          Back
        </Link>
        <p className="eyebrow">Server Action</p>
        <h1>Contact form</h1>
        <p className="lede">
          Your enquiry goes to the team inbox. Include the email address we can use to reply.
        </p>
        <ContactForm />
      </section>
    </main>
  );
}
