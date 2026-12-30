import type { OpenClawPluginApi } from "openclaw/plugin-sdk/plugin-entry";

import type { MailboxConfig } from "./config";
import { describeFailure } from "./safe";
import { backoffMillis, sleep } from "./wait";

export interface Notice {
  /** Posting the same key again adds nothing to the session. */
  readonly key: string;
  readonly type: "new-mail" | "mail-gap" | "stopped";
  readonly text: string;
  readonly data: Record<string, unknown>;
}

/** Resolves once the notice is in the session. Rejects only when the signal aborts. */
export type PostNotice = (notice: Notice, signal: AbortSignal) => Promise<void>;

/**
 * Post into the operator's session with OpenClaw's transcript-only notice. It starts no agent turn
 * and is left out of model context, because `systemEvent` and `deliver` are omitted.
 */
export const createPostNotice = (
  system: OpenClawPluginApi["runtime"]["system"],
  { agentId, sessionKey }: Pick<MailboxConfig, "agentId" | "sessionKey">,
  onWaiting: (reason: string | undefined) => void,
): PostNotice => {
  const attemptPost = async ({ key, ...notice }: Notice): Promise<string | undefined> => {
    try {
      const generation = await system.captureSessionGeneration({ agentId, sessionKey });
      if (generation === undefined) return "the session has no conversation yet";
      const result = await system.postSessionNotice({ generation, notice, idempotencyKey: key });
      return result.status === "posted" ? undefined : `the notice was ${result.status}`;
    } catch (error) {
      return describeFailure(error);
    }
  };
  return async (notice, signal) => {
    for (let attempt = 0; ; attempt += 1) {
      signal.throwIfAborted();
      const problem = await attemptPost(notice);
      onWaiting(problem);
      if (problem === undefined) return;
      await sleep(backoffMillis(attempt), signal);
    }
  };
};
