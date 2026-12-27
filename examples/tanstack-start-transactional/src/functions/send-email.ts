import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { submitContact } from "./submit-contact.server";

const sendEmailInput = z.object({
  email: z.string().email().max(254),
  subject: z.string().trim().min(1).max(160),
  message: z.string().trim().min(1).max(4000),
});

export const sendEmail = createServerFn({ method: "POST" })
  .validator(sendEmailInput)
  .handler(({ data }) => submitContact(data));
