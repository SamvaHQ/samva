import type { SamvaInboundMessage } from "@samva/ai-sdk";

/** The fields of a `mailbox.message.received` event the agent relies on. */
export interface ReceivedMessage extends SamvaInboundMessage {
  /** The sender's email address, or their number in E.164 form on WhatsApp. */
  readonly fromAddress: string;
  readonly subject: string | null;
  readonly text: string | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** Skip unfamiliar channels, but surface malformed data on channels we handle. */
export const parseReceivedMessage = (
  data: unknown,
): ReceivedMessage | "unsupported-channel" | undefined => {
  if (!isRecord(data) || typeof data.mailboxId !== "string") return undefined;
  const message = data.message;
  if (!isRecord(message)) return undefined;
  // Older email events omit the channel.
  const channel = message.channel === undefined ? "email" : message.channel;
  if (typeof channel !== "string" || !channel.trim()) return undefined;
  if (channel !== "email" && channel !== "whatsapp") return "unsupported-channel";
  if (typeof message.id !== "string") return undefined;
  const from = message.from;
  if (!isRecord(from) || typeof from.address !== "string") return undefined;
  return {
    mailboxId: data.mailboxId,
    messageId: message.id,
    channel,
    fromAddress: from.address,
    subject: typeof message.subject === "string" ? message.subject : null,
    text: typeof message.text === "string" ? message.text : null,
  };
};

const AUTOMATED_SENDER = /(^|[._-])(no-?reply|do-?not-?reply|mailer-daemon|postmaster)@/i;

/** Replying to an automated sender starts a mail loop, so the agent never drafts for one. */
export const isAutomatedSender = (address: string): boolean => AUTOMATED_SENDER.test(address);
