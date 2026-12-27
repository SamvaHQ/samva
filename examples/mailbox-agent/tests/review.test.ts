import { strict as assert } from "node:assert";

import { createClient } from "samva";
import { test } from "vitest";

import { loadReplyForReview } from "../src/review";

const mailbox = "mbx_0000000000000001";
const reply = (id: string, to: string, reviewRound: number) => ({
  id,
  type: "reply",
  state: "approvalRequired",
  proposedBy: { kind: "apiKey", id: "key_0000000000000001" },
  decision: { reviewRound },
  intent: { channel: "email", to: [to], text: "Thanks for your message." },
});

const reviewDesk = (isReviewer = true) => {
  const first = reply("mbxact_0000000000000001", "one@example.com", 1);
  const target = reply("mbxact_0000000000000002", "two@example.com", 3);
  const pending = [first, target];
  const calls: string[] = [];
  const person = createClient({
    authToken: "test-user",
    orgSlug: "example",
    baseUrl: "https://api.samva.test",
    fetch: Object.assign(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        const path = new URL(request.url).pathname;
        calls.push(`${request.method} ${path}`);
        const action = pending.find((item) => path.split("/")[5] === item.id);
        assert.ok(action);
        if (request.method === "GET") return Response.json(action);
        assert.equal(path, `/v1/mailboxes/${mailbox}/actions/${action.id}/approve`);
        if (!isReviewer) {
          return Response.json(
            { _tag: "ForbiddenError", message: "Not an eligible reviewer" },
            { status: 403 },
          );
        }
        const body = await request.json();
        if (body.reviewRound !== action.decision.reviewRound) {
          return Response.json(
            {
              _tag: "ConflictError",
              resource: "Mailbox",
              id: mailbox,
              code: "review_changed",
              message: "Stale review",
            },
            { status: 409 },
          );
        }
        return Response.json(
          { ...action, state: "queued", send: { actionId: action.id, state: "queued" } },
          { status: 202 },
        );
      },
      { preconnect: () => {} },
    ),
  });
  return { calls, person, pending, target };
};

test("opening the receipt reads only that reply, even when the queue changes", async () => {
  const { calls, person, pending, target } = reviewDesk();
  const review = await loadReplyForReview(person, mailbox, target.id);
  assert.deepEqual(review.intent.to, ["two@example.com"]);
  assert.deepEqual(review.decision, { id: mailbox, actionId: target.id, reviewRound: 3 });
  const path = `/v1/mailboxes/${mailbox}/actions/${target.id}`;
  assert.deepEqual(calls, [`GET ${path}`]);
  pending.reverse();

  // The person chooses Approve on this review, independently of opening it.
  const result = await person.mailboxes.approveAction(review.decision);
  assert.equal(result.type, "reply");
  assert.equal(result.send.actionId, target.id);
  assert.equal(result.send.state, "queued");
  assert.deepEqual(calls, [`GET ${path}`, `POST ${path}/approve`]);
});

test("a changed round needs a new review, not an automatic retry", async () => {
  const { calls, person, target } = reviewDesk();
  const review = await loadReplyForReview(person, mailbox, target.id);
  target.decision.reviewRound++;
  await assert.rejects(person.mailboxes.approveAction(review.decision), /Stale review/);
  assert.equal(calls.length, 2);
});

test("a refused decision stops without trying a different credential", async () => {
  const { calls, person, target } = reviewDesk(false);
  const review = await loadReplyForReview(person, mailbox, target.id);
  await assert.rejects(person.mailboxes.approveAction(review.decision), /Not an eligible reviewer/);
  assert.equal(calls.length, 2);
});

test("a resolved reply cannot be reviewed again", async () => {
  const { calls, person, target } = reviewDesk();
  target.state = "completed";
  await assert.rejects(loadReplyForReview(person, mailbox, target.id), /unavailable/);
  assert.equal(calls.length, 1);
});
