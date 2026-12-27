import { dispatchSupabaseAuthEmail } from "./dispatch.tsx";
import { getRequiredEnv } from "./env.ts";
import { SamvaSendError } from "./samva.ts";
import type { HookEnv, SamvaClient } from "./types.ts";
import { InvalidHookPayload } from "./verify-url.ts";
import { verifySupabaseSendEmailHook } from "./verify.ts";

export interface SendEmailHookHandlerOptions {
  readonly client: SamvaClient;
  readonly env: HookEnv;
  readonly recordAcceptance?: (key: string, messageId: string) => void;
}

export function createSendEmailHookHandler(options: SendEmailHookHandlerOptions) {
  return async function handleSendEmailHook(request: Request): Promise<Response> {
    if (request.method !== "POST") {
      return new Response("method not allowed", { status: 405 });
    }

    try {
      getRequiredEnv(options.env, "SEND_EMAIL_HOOK_SECRET");
    } catch {
      return new Response("missing webhook secret", { status: 500 });
    }

    let payload;
    try {
      payload = await verifySupabaseSendEmailHook(request, options.env);
    } catch {
      return new Response("invalid signature", { status: 401 });
    }

    try {
      const eventId = request.headers.get("webhook-id")?.trim();
      if (!eventId) throw new InvalidHookPayload("Missing webhook ID");
      await dispatchSupabaseAuthEmail(
        payload,
        options.client,
        options.env,
        eventId,
        options.recordAcceptance,
      );
      return new Response(null, { status: 200 });
    } catch (error) {
      if (error instanceof InvalidHookPayload)
        return new Response("invalid email action", { status: 400 });
      return new Response("send failed", { status: error instanceof SamvaSendError ? 502 : 500 });
    }
  };
}
