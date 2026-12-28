import { render, toPlainText } from "react-email";

import { ConfirmSignup, EmailChange, Invite, MagicLink, Reauth, Recovery } from "./emails/index.ts";
import { getRequiredEnv } from "./env.ts";
import type { EmailData, HookEnv, SamvaClient, SendEmailHookPayload } from "./types.ts";
import {
  InvalidHookPayload,
  deliveryTargetsForEmailData,
  type EmailDeliveryTarget,
} from "./verify-url.ts";

interface RenderedEmail {
  readonly subject: string;
  readonly html: string;
  readonly text: string;
}

export async function dispatchSupabaseAuthEmail(
  payload: SendEmailHookPayload,
  client: SamvaClient,
  env: HookEnv,
  eventId: string,
  recordAcceptance?: (key: string, messageId: string) => void,
): Promise<void> {
  const from = getRequiredEnv(env, "SAMVA_FROM");
  const targets = deliveryTargetsForEmailData(payload.user, payload.email_data, env);

  for (const target of targets) {
    const rendered = await renderForAction(payload.email_data, target);
    const key = deliveryKey(eventId, payload.email_data.email_action_type, target.role);
    const receipt = await client.messages.send(
      {
        from: { email: from },
        to: [{ email: target.email }],
        channel: "email",
        email: { ...rendered, tracking: { opens: false, clicks: false } },
        mailboxHistory: { visibility: "off" },
      },
      key,
    );
    recordAcceptance?.(key, receipt.id);
  }
}

/** Redelivery can reorder targets. A role is stable and contains no address, code or link. */
export function deliveryKey(
  eventId: string,
  action: string,
  role: EmailDeliveryTarget["role"],
): string {
  const purpose = role === "primary" ? action : `${action}-${role}`;
  return `supabase-${purpose}-${eventId}`;
}

export async function renderForAction(
  data: EmailData,
  target: EmailDeliveryTarget,
): Promise<RenderedEmail> {
  const html = await renderHtmlForAction(data, target);
  return {
    subject: subjectForAction(data.email_action_type),
    html,
    text: toPlainText(html),
  };
}

function subjectForAction(actionType: string): string {
  switch (actionType) {
    case "signup":
      return "Confirm your email";
    case "invite":
      return "You're invited";
    case "magiclink":
      return "Your magic link";
    case "recovery":
      return "Reset your password";
    case "email_change":
      return "Confirm email change";
    case "reauthentication":
      return "Confirm it's you";
    default:
      throw new Error(`Unhandled email_action_type: ${actionType}`);
  }
}

async function renderHtmlForAction(data: EmailData, target: EmailDeliveryTarget): Promise<string> {
  switch (data.email_action_type) {
    case "signup":
      return render(<ConfirmSignup url={requiredURL(target, data.email_action_type)} />);
    case "invite":
      return render(<Invite url={requiredURL(target, data.email_action_type)} />);
    case "magiclink":
      return render(<MagicLink url={requiredURL(target, data.email_action_type)} />);
    case "recovery":
      return render(<Recovery url={requiredURL(target, data.email_action_type)} />);
    case "email_change":
      return render(
        <EmailChange url={requiredURL(target, data.email_action_type)} otp={target.otp ?? ""} />,
      );
    case "reauthentication":
      return render(<Reauth otp={target.otp ?? data.token} />);
    default:
      throw new InvalidHookPayload("Unsupported email action");
  }
}

function requiredURL(target: EmailDeliveryTarget, actionType: string): string {
  if (!target.verifyURL) {
    throw new Error(`Cannot render ${actionType} email without a verify URL.`);
  }
  return target.verifyURL;
}
