import { createMailboxClient } from "../../src/binding";
import { runCommand } from "../../src/command";
import { readConfig, SYNTHETIC_API_KEY, type MailboxConfig } from "../../src/config";
import { MailboxFollower, type Position } from "../../src/follower";
import type { Notice } from "../../src/notices";
import { Replies, type ReplyRecord } from "../../src/replies";
import { MAILBOX_ID, ORGANIZATION_ID, type SyntheticSamva } from "./samva";

/** OpenClaw's durable stores, kept across restarts of the plugin. */
export class Memory {
  readonly positions = new Map<string, Position>();
  readonly replies = new Map<string, ReplyRecord>();
}

export const configFor = (samva: SyntheticSamva): MailboxConfig => {
  const result = readConfig({
    organizationId: ORGANIZATION_ID,
    mailboxId: MAILBOX_ID,
    apiKey: SYNTHETIC_API_KEY,
    testOrigin: samva.origin,
  });
  if (!result.ok) throw new Error(result.problem);
  return result.config;
};

export interface PluginOptions {
  readonly memory?: Memory;
  /** Stands in for the operator's session. Notices with a known key are not repeated. */
  readonly session?: Map<string, Notice>;
  readonly postNotice?: (notice: Notice, signal: AbortSignal) => Promise<void>;
  readonly now?: () => number;
}

/** The plugin's own parts wired as `src/index.ts` wires them, without an OpenClaw host. */
export const startPlugin = (samva: SyntheticSamva, options: PluginOptions = {}) => {
  const { memory = new Memory(), session = new Map<string, Notice>(), now = Date.now } = options;
  const config = configFor(samva);
  const client = createMailboxClient(config);
  const logs: string[] = [];
  const log = (line: string) => void logs.push(line);
  const follower = new MailboxFollower({
    client,
    config,
    store: {
      lookup: async (id) => memory.positions.get(id),
      register: async (id, position) => void memory.positions.set(id, position),
    },
    postNotice:
      options.postNotice ??
      (async (notice) => {
        if (!session.has(notice.key)) session.set(notice.key, notice);
      }),
    log: { info: log, warn: log },
  });
  const replies = new Replies({
    client,
    config,
    now,
    store: {
      lookup: async (id) => memory.replies.get(id),
      register: async (id, record) => void memory.replies.set(id, record),
      registerIfAbsent: async (id, record) => {
        if (memory.replies.has(id)) return false;
        memory.replies.set(id, record);
        return true;
      },
      delete: async (id) => memory.replies.delete(id),
    },
  });
  const samvaCommand = (args: string, assertOwnerCurrent?: () => void): Promise<string> =>
    runCommand(
      { mailboxId: MAILBOX_ID, follower, replies, waiting: () => undefined },
      { args, assertOwnerCurrent },
    );
  return { follower, memory, session, logs, command: samvaCommand };
};
