import type { SamvaClient } from "samva";

/** Load the exact reply for a person's review. Opening a review never decides it. */
export const loadReplyForReview = async (person: SamvaClient, id: string, actionId: string) => {
  const action = await person.mailboxes.getAction({ id, actionId });
  if (
    action.id !== actionId ||
    action.type !== "reply" ||
    action.state !== "approvalRequired" ||
    !action.intent ||
    !action.decision ||
    !Number.isSafeInteger(action.decision.reviewRound) ||
    action.decision.reviewRound < 1
  ) {
    throw new Error("This reply is unavailable for review. Check its current status.");
  }

  return {
    proposedBy: action.proposedBy,
    intent: action.intent,
    decision: Object.freeze({ id, actionId, reviewRound: action.decision.reviewRound }),
  };
};
