"use server";

import { submitContact, validContact } from "../../lib/contact-email";

export interface ContactFormState {
  readonly status: "idle" | "success" | "error";
  readonly message: string;
}

const getField = (formData: FormData, field: string): string =>
  String(formData.get(field) ?? "").trim();

// A per-instance burst limit for the demo. Use a shared rate limit in production.
let nextSubmission = 0;

export async function sendContactEmail(
  _state: ContactFormState,
  formData: FormData,
): Promise<ContactFormState> {
  const contact = {
    name: getField(formData, "name"),
    email: getField(formData, "email"),
    message: getField(formData, "message"),
  };
  if (!validContact(contact))
    return {
      status: "error",
      message: "Check your email and enter a message of up to 4,000 characters.",
    };
  if (Date.now() < nextSubmission)
    return { status: "error", message: "Please wait a moment and try again." };
  nextSubmission = Date.now() + 10_000;

  try {
    await submitContact(contact);
    return { status: "success", message: "Your enquiry was accepted." };
  } catch {
    return { status: "error", message: "Unable to submit the enquiry. Try again later." };
  }
}
