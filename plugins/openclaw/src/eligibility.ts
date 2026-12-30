import type { SamvaClient } from "samva";

import type { Binding } from "./binding";
import type { MailboxConfig } from "./config";

type Mailboxes = SamvaClient["mailboxes"];
type MailboxMessage = Awaited<ReturnType<Mailboxes["getMessage"]>>;
type MailboxThread = Awaited<ReturnType<Mailboxes["getThread"]>>;
export type EmailMessage = Extract<MailboxMessage, { channel: "email" }>;

/** Why a message cannot be answered here. The text is shown to the operator. */
export class IneligibleError extends Error {
  override readonly name = "IneligibleError";
}

const HEADER_LIMIT_BYTES = 256 * 1024;
const HEADER_TIMEOUT_MILLIS = 15_000;

const AUTOMATED_LOCAL_PART =
  /(^|[._+-])(?:no[._-]?reply|do[._-]?not[._-]?reply|mailer-daemon|postmaster|bounces?)(?=$|[._+-])/i;

const isAutomatedAddress = (address: string): boolean => {
  const at = address.lastIndexOf("@");
  return at > 0 && AUTOMATED_LOCAL_PART.test(address.slice(0, at));
};

/** Header values by lowercase name, with folded lines joined. */
export const parseHeaders = (block: string): ReadonlyMap<string, ReadonlyArray<string>> => {
  const headers = new Map<string, string[]>();
  for (const line of block.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) {
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    headers.set(name, [...(headers.get(name) ?? []), line.slice(colon + 1).trim()]);
  }
  return headers;
};

/** Bounces, auto-replies and list mail, by the headers their senders are meant to set. */
export const isAutomatedMail = (headers: ReadonlyMap<string, ReadonlyArray<string>>): boolean => {
  const some = (name: string, test: (value: string) => boolean) =>
    (headers.get(name) ?? []).some((value) => test(value.toLowerCase()));
  const token = (value: string) => value.split(";", 1)[0]?.trim() ?? "";
  return (
    some("auto-submitted", (value) => token(value) !== "no") ||
    some("precedence", (value) => ["bulk", "list", "junk", "auto_reply"].includes(token(value))) ||
    some("return-path", (value) => value.replace(/\s/g, "") === "<>") ||
    some("content-type", (value) => token(value) === "multipart/report") ||
    ["list-id", "list-unsubscribe", "list-post", "x-autoreply", "x-autorespond"].some((name) =>
      headers.has(name),
    )
  );
};

/** Read a stored message only as far as the blank line that ends its headers. */
const readHeaderBlock = async (url: string, config: MailboxConfig): Promise<string> => {
  const { protocol, origin } = new URL(url);
  if (protocol !== "https:" && origin !== config.testOrigin) throw new Error("Unsafe download URL");
  // The download URL carries its own access, so the API key stays out of this request.
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(HEADER_TIMEOUT_MILLIS),
  });
  if (!response.ok || response.body === null) throw new Error("Download failed");
  const decoder = new TextDecoder("latin1");
  let text = "";
  for await (const chunk of response.body) {
    text += decoder.decode(chunk, { stream: true });
    const end = /\r?\n\r?\n/.exec(text);
    if (end !== null) return text.slice(0, end.index);
    if (text.length > HEADER_LIMIT_BYTES) break;
  }
  throw new Error("No end of headers");
};

const assertMessage = (message: EmailMessage, { ownAddresses }: Binding): void => {
  if (message.direction !== "inbound") {
    throw new IneligibleError("That message was sent from this mailbox.");
  }
  const sender = message.from.address.trim().toLowerCase();
  if (ownAddresses.has(sender)) throw new IneligibleError("That message is from this mailbox.");
  if (message.replyTo.some((address) => address.trim().toLowerCase() !== sender)) {
    throw new IneligibleError("Replies to that message would go to a different address.");
  }
  if (message.safety !== undefined && message.safety.level !== "normal") {
    throw new IneligibleError("Samva marked that message as unsafe.");
  }
  if (isAutomatedAddress(sender)) throw new IneligibleError("That message is automated.");
};

const assertThread = (thread: MailboxThread): void => {
  if (thread.folder === "spam" || thread.folder === "trash") {
    throw new IneligibleError(`That conversation is in ${thread.folder}.`);
  }
  if (thread.safety !== undefined && thread.safety !== "normal") {
    throw new IneligibleError("Samva marked that conversation as unsafe.");
  }
  if (thread.unsubscribe !== undefined && thread.unsubscribe !== null) {
    throw new IneligibleError("That message is from a mailing list.");
  }
};

/**
 * Fetch the original again and refuse anything a person should not answer from chat. The API
 * leaves `Auto-Submitted` and similar headers out of a message, so they are read from the stored
 * original; if that fails the message is refused, because its sender is unproven.
 */
export const loadEligibleOriginal = async (
  client: SamvaClient,
  config: MailboxConfig,
  binding: Binding,
  messageId: string,
): Promise<EmailMessage> => {
  const id = config.mailboxId;
  const message = await client.mailboxes.getMessage({ id, messageId });
  if (message.id !== messageId) throw new IneligibleError("Samva returned a different message.");
  if (message.channel !== "email") throw new IneligibleError("Only email can be answered here.");
  assertMessage(message, binding);

  const thread = await client.mailboxes.getThread({ id, threadId: message.threadId });
  if (thread.id !== message.threadId) {
    throw new IneligibleError("Samva returned a different conversation.");
  }
  assertThread(thread);

  const { url } = await client.mailboxes.getMessageRaw({ id, messageId });
  const block = await readHeaderBlock(url, config).catch(() => {
    throw new IneligibleError("Its original headers could not be read to rule out automated mail.");
  });
  if (isAutomatedMail(parseHeaders(block))) {
    throw new IneligibleError("That message is a bounce, an automatic reply or list mail.");
  }
  return message;
};
