import { supabaseAuthBaseURL } from "./env.ts";
import type { EmailData, HookEnv, User } from "./types.ts";

interface VerifyURLInput {
  readonly tokenHash: string;
  readonly type: string;
  readonly redirectTo: string;
  readonly siteURL: string;
}

export class InvalidHookPayload extends Error {}

export interface EmailDeliveryTarget {
  readonly role: "primary" | "current" | "new";
  readonly email: string;
  readonly verifyURL?: string;
  readonly otp?: string;
}

export function buildVerifyURL(input: VerifyURLInput, env: HookEnv): string {
  const tokenHash = input.tokenHash?.trim();
  if (!tokenHash) {
    throw new InvalidHookPayload(
      `Cannot build Supabase verify URL for ${input.type} without token_hash.`,
    );
  }

  const redirectTo = input.redirectTo?.trim() || input.siteURL?.trim();
  if (!redirectTo) {
    throw new InvalidHookPayload(
      `Cannot build Supabase verify URL for ${input.type} without redirect_to or site_url.`,
    );
  }

  const params = new URLSearchParams({
    token: tokenHash,
    type: input.type,
    redirect_to: redirectTo,
  });

  return `${supabaseAuthBaseURL(env)}/auth/v1/verify?${params}`;
}

export function deliveryTargetsForEmailData(
  user: User,
  data: EmailData,
  env: HookEnv,
): ReadonlyArray<EmailDeliveryTarget> {
  if (!user?.email?.trim() || !data?.email_action_type)
    throw new InvalidHookPayload("Incomplete email request");
  if (data.email_action_type === "reauthentication") {
    if (!data.token?.trim()) throw new InvalidHookPayload("Missing reauthentication code");
    return [{ role: "primary", email: user.email, otp: data.token }];
  }

  if (data.email_action_type === "email_change") {
    return emailChangeTargets(user, data, env);
  }

  return [
    {
      role: "primary",
      email: user.email,
      verifyURL: buildVerifyURL(
        {
          tokenHash: data.token_hash,
          type: data.email_action_type,
          redirectTo: data.redirect_to,
          siteURL: data.site_url,
        },
        env,
      ),
    },
  ];
}

function emailChangeTargets(
  user: User,
  data: EmailData,
  env: HookEnv,
): ReadonlyArray<EmailDeliveryTarget> {
  const newEmail = user.new_email?.trim();

  if (!newEmail) throw new InvalidHookPayload("Missing new address");

  const target = (
    role: "current" | "new",
    email: string,
    tokenHash: string,
    otp: string | undefined,
  ): EmailDeliveryTarget => {
    if (!otp?.trim()) throw new InvalidHookPayload("Missing email-change code");
    return {
      role,
      email,
      otp,
      verifyURL: buildVerifyURL(
        {
          tokenHash,
          type: data.email_action_type,
          redirectTo: data.redirect_to,
          siteURL: data.site_url,
        },
        env,
      ),
    };
  };
  if (data.token_hash_new?.trim()) {
    // Secure Email Change pairs the current address with token_hash_new, and the new one with token_hash.
    return [
      target("current", user.email, data.token_hash_new, data.token),
      target("new", newEmail, data.token_hash, data.token_new),
    ];
  }
  return [target("new", newEmail, data.token_hash, data.token_new?.trim() || data.token)];
}
