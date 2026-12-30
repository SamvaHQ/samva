import { createClient, SamvaTransportError, type SamvaClient } from "samva";

import type { MailboxConfig } from "./config";
import { statusOf } from "./safe";

/** The configuration, key or mailbox is not what this plugin accepts. Retrying cannot help. */
export class BindingError extends Error {
  override readonly name = "BindingError";
}

export interface Binding {
  /** Identifies the API key without revealing it. */
  readonly credentialId: string;
  /** The key holds `send`, so `/samva reply` can work. */
  readonly canReply: boolean;
  /** The mailbox's own addresses, lowercase. Mail from one of them is never answered. */
  readonly ownAddresses: ReadonlySet<string>;
}

export const createMailboxClient = (config: MailboxConfig): SamvaClient =>
  createClient({
    apiKey: config.apiKey,
    ...(config.testOrigin === undefined ? {} : { baseUrl: config.testOrigin }),
  });

const ACCEPTED_PERMISSIONS = new Set<string>(["read", "send"]);

/**
 * Confirm that the key belongs to the configured organization, reaches only the configured
 * mailbox, and holds nothing but `read` and `send` there, and that the mailbox is shared.
 */
export const verifyBinding = async (
  client: SamvaClient,
  config: MailboxConfig,
  signal?: AbortSignal,
): Promise<Binding> => {
  const options = signal === undefined ? {} : { signal };
  const { organization, credential } = await client.whoami.get(options);
  if (organization.id !== config.organizationId) {
    throw new BindingError("The key belongs to a different organization.");
  }
  if (credential.type !== "apiKey" || credential.access.mode !== "restricted") {
    throw new BindingError("Use a restricted API key. Full-access credentials are refused.");
  }
  const { resources, mailboxes } = credential.access;
  if (Object.values(resources).some((access) => access !== null && access !== undefined)) {
    throw new BindingError(
      "The key reaches more than mailboxes. Use one with mailbox access only.",
    );
  }
  const mailboxIds = mailboxes?.mailboxIds ?? [];
  if (mailboxIds.length !== 1 || mailboxIds[0] !== config.mailboxId) {
    throw new BindingError("The key must list the configured mailbox and no other.");
  }
  const permissions: ReadonlyArray<string> = mailboxes?.permissions ?? [];
  if (
    !permissions.includes("read") ||
    permissions.some((name) => !ACCEPTED_PERMISSIONS.has(name))
  ) {
    throw new BindingError("The key must hold read, optionally send, and no other permission.");
  }

  const mailbox = await client.mailboxes.get({ id: config.mailboxId }, options);
  if (mailbox.id !== config.mailboxId || mailbox.kind !== "shared") {
    throw new BindingError("The mailbox must be a shared mailbox.");
  }
  return {
    credentialId: credential.id,
    canReply: permissions.includes("send"),
    ownAddresses: new Set(mailbox.endpoints.map(({ address }) => address.toLowerCase())),
  };
};

/** Whether a failed read may succeed later without anyone changing anything. */
export const isTransient = (error: unknown): boolean => {
  const status = statusOf(error);
  if (status === undefined) return error instanceof SamvaTransportError;
  return status === 408 || status === 429 || status >= 500;
};
