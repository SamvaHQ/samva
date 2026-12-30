import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";

import { createMailboxClient } from "./binding";
import { runCommand } from "./command";
import { readConfig } from "./config";
import { MailboxFollower, type Position } from "./follower";
import { createPostNotice } from "./notices";
import { Replies, type ReplyRecord } from "./replies";

export default definePluginEntry({
  id: "samva",
  name: "Samva mailbox",
  description: "Announces new mail in one shared Samva mailbox and replies when its owner asks.",
  register(api) {
    if (api.registrationMode !== "full") return;

    const result = readConfig(api.pluginConfig);
    const command = {
      name: "samva",
      description: "Samva mailbox: status, reply, receipt, resume",
      acceptsArgs: true,
      requireAuth: true,
      // Gateway clients need this scope. In a chat channel it limits the command to the owner.
      requiredScopes: ["operator.admin" as const],
    };
    if (!result.ok) {
      api.logger.warn(`not configured: ${result.problem}`);
      api.registerCommand({
        ...command,
        handler: () => ({ text: `The Samva plugin is not configured. ${result.problem}` }),
      });
      return;
    }

    const { config } = result;
    const client = createMailboxClient(config);
    let waiting: string | undefined;
    let health: { report(error: Error): void; clear(): void } | undefined;

    const follower = new MailboxFollower({
      client,
      config,
      store: api.runtime.state.openKeyedStoreV2<Position>({
        namespace: "positions",
        retention: "retained",
      }),
      postNotice: createPostNotice(api.runtime.system, config, (reason) => {
        waiting = reason;
      }),
      log: api.logger,
      onFailure: (error) => health?.report(error),
      onRecovered: () => health?.clear(),
    });
    const replies = new Replies({
      client,
      config,
      // Never evicted: a forgotten record would allow a second reply.
      store: api.runtime.state.openKeyedStoreV2<ReplyRecord>({
        namespace: "replies",
        retention: "retained",
      }),
    });

    api.registerService({
      id: "mailbox",
      start(context) {
        const { serviceHealth } = context;
        health = serviceHealth && {
          report: serviceHealth.reportFailure,
          clear: serviceHealth.clearFailure,
        };
        follower.start();
      },
      stop: () => follower.stop(),
    });
    api.registerCommand({
      ...command,
      handler: async (context) => ({
        text: await runCommand(
          { mailboxId: config.mailboxId, follower, replies, waiting: () => waiting },
          context,
        ),
      }),
    });
  },
});
