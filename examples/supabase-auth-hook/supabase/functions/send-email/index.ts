import { getRequiredEnv } from "./env.ts";
import { createSendEmailHookHandler } from "./handler.ts";
import { createSamvaClient } from "./samva.ts";

const env = Deno.env.toObject();
getRequiredEnv(env, "SEND_EMAIL_HOOK_SECRET");
const samva = createSamvaClient(getRequiredEnv(env, "SAMVA_API_KEY"));

Deno.serve(createSendEmailHookHandler({ client: samva, env }));
