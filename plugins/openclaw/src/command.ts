import { BindingError } from "./binding";
import { IneligibleError } from "./eligibility";
import type { FollowState, MailboxFollower, ResumeResult } from "./follower";
import type { Receipt, Repeat, Replies, ReplyOutcome, Resolution } from "./replies";
import { describeFailure, isIdentifier, safeCode, safeId } from "./safe";

/**
 * OpenClaw cuts command arguments at 4096 characters without saying so. Anything that long may
 * be missing its end, so it is refused.
 */
const HOST_ARGS_LIMIT = 4096;

const USAGE = [
  "/samva status: what this plugin follows and whether it is running",
  "/samva reply <message-id> <text>: answer one email in its thread",
  "/samva receipt <message-id>: what became of that reply",
  "/samva resume: start again after a stop or a gap",
  "",
  "Replies go through Samva's rules. If no rule holds this key's sends, a reply goes out without review.",
].join("\n");

export interface CommandContext {
  readonly args?: string | undefined;
  readonly assertOwnerCurrent?: (() => void) | undefined;
}

export interface CommandDeps {
  readonly mailboxId: string;
  readonly follower: Pick<MailboxFollower, "state" | "resume">;
  readonly replies: Pick<Replies, "reply" | "inspect">;
  /** Why the last notice has not been posted yet. */
  readonly waiting: () => string | undefined;
}

const describeState = (state: FollowState): string => {
  switch (state.phase) {
    case "live":
      return "Following new mail.";
    case "starting":
      return "Starting.";
    case "reconnecting":
      return "Reconnecting to Samva.";
    case "gap":
      return "Paused: some mail may have arrived without a notice. Check Samva Mail, then run /samva resume.";
    case "stopped":
      return `Stopped: ${state.reason} Fix the cause, then run /samva resume.`;
    case "idle":
      return "Not running.";
  }
};

const describeReceipt = (receipt: Receipt, resolution: Resolution | undefined): string => {
  switch (receipt.state) {
    case "approvalRequired":
      return "Held for review. Nothing has been sent. An authorized reviewer must decide in Samva Mail.";
    case "queued":
      return "Queued to send. No approval is pending, so it can go out without review. Samva has not accepted it yet.";
    case "accepted":
    case "completed":
      return "Samva accepted the reply. That does not confirm delivery to the recipient.";
    case "uncertain":
      return "Samva cannot tell yet whether this was sent. Do not send a replacement. Contact Samva support with the action ID.";
    case "notSent": {
      if (resolution === "denied") return "Denied in review. Nothing was sent.";
      if (resolution === "cancelled") return "Cancelled before a decision. Nothing was sent.";
      if (receipt.decision?.outcome === "refuse") return "Refused by policy. Nothing was sent.";
      const code = safeCode(receipt.problem?.code);
      return `Not sent${code === undefined ? "" : ` (${code})`}.`;
    }
    default:
      return "Samva returned a state this plugin does not know. Check the action in Samva Mail.";
  }
};

/** Errors this plugin wrote itself are shown; anything else is reduced to its tag and status. */
const explain = (error: unknown): string =>
  error instanceof BindingError || error instanceof IneligibleError
    ? error.message
    : `${describeFailure(error)}.`;

const RECONCILE =
  "Open the thread in Samva Mail, look for the reply there and among actions waiting for approval, and answer from there if there is none.";

const NEXT_STEP: Record<Repeat, string> = {
  allowed:
    "To find out, repeat the same command with exactly the same text before changing the API key. Samva matches it to the earlier request.",
  "too-old": `It is too old to repeat safely, so nothing was sent now. ${RECONCILE}`,
  "key-changed": `It was made with a different API key, or the key was not recorded. Repeating it could send twice, so nothing was sent now. ${RECONCILE}`,
  ineligible: `Nothing was sent now. ${RECONCILE}`,
};

const describeOutcome = (messageId: string, outcome: ReplyOutcome): string => {
  switch (outcome.kind) {
    case "recorded": {
      const { receipt, resolution, earlier } = outcome;
      const ids = [`Action ${safeId(receipt.actionId)}`];
      if (receipt.messageId !== null) ids.push(`sent message ${safeId(receipt.messageId)}`);
      return [
        ...(earlier ? [`${messageId} already has a reply from here. No other was sent.`] : []),
        describeReceipt(receipt, resolution),
        `${ids.join(", ")}.`,
      ].join("\n");
    }
    case "rejected":
      return `Samva rejected the reply (${describeFailure(outcome.error)}). Nothing was sent.`;
    case "unknown": {
      const why = outcome.error === undefined ? "" : ` ${explain(outcome.error)}`;
      return `The outcome is unknown: Samva may already have a reply to ${messageId}.${why} ${NEXT_STEP[outcome.repeat]}`;
    }
    case "unreadable":
      return `A reply was already requested as action ${safeId(outcome.actionId)}, but its state could not be read (${describeFailure(outcome.error)}). No other was sent.`;
    case "different-text":
      return "An earlier reply with other text has an unknown outcome, so this one was not sent. Repeat the earlier text exactly, or check the thread in Samva Mail.";
    case "none":
      return "No reply to that message was sent from here.";
  }
};

const describeResume = (result: ResumeResult): string => {
  switch (result.kind) {
    case "already-running":
      return "Already running.";
    case "pending":
      return "Still connecting. Check /samva status.";
    case "failed":
      return `Could not resume: ${result.reason}`;
    case "resumed":
      return "Following new mail again from the saved position.";
    case "resumed-after-gap": {
      const { unreadThreads, more } = result;
      if (unreadThreads.length === 0)
        return "Following new mail from now. The inbox has no unread threads.";
      return [
        "Following new mail from now. These inbox threads are unread and may not have had a notice:",
        ...unreadThreads,
        ...(more ? ["There are more in Samva Mail."] : []),
      ].join("\n");
    }
  }
};

/** Handles `/samva`. Always returns text: a throw would make OpenClaw answer "try again later". */
export const runCommand = async (deps: CommandDeps, context: CommandContext): Promise<string> => {
  const args = context.args ?? "";
  const [, verb = "", messageId = "", text = ""] =
    /^\s*(\S*)\s*(\S*)\s*([\s\S]*?)\s*$/.exec(args) ?? [];
  try {
    switch (verb) {
      case "status": {
        const waiting = deps.waiting();
        return [
          `Mailbox ${deps.mailboxId}`,
          describeState(deps.follower.state),
          ...(waiting === undefined ? [] : [`A notice is waiting: ${waiting}.`]),
        ].join("\n");
      }
      case "resume":
        context.assertOwnerCurrent?.();
        return describeResume(await deps.follower.resume());
      case "reply":
      case "receipt":
        break;
      default:
        return USAGE;
    }
    if (!isIdentifier(messageId, "msg")) return "Pass the message ID from the notice, like msg_...";
    if (verb === "receipt") {
      return describeOutcome(messageId, await deps.replies.inspect(messageId));
    }
    if (args.length >= HOST_ARGS_LIMIT) {
      return "That reply is too long for a chat command and may have been cut. Nothing was sent. Use Samva Mail.";
    }
    if (text === "") return "Add the text of the reply after the message ID.";
    const outcome = await deps.replies.reply(messageId, text, () => context.assertOwnerCurrent?.());
    return describeOutcome(messageId, outcome);
  } catch (error) {
    return verb === "reply"
      ? `Nothing was sent. ${explain(error)}`
      : `That did not work. ${explain(error)}`;
  }
};
