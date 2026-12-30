export interface MailboxConfig {
  readonly organizationId: string;
  readonly mailboxId: string;
  readonly apiKey: string;
  readonly agentId: string;
  readonly sessionKey: string;
  /** Set only for local tests; see {@link readTestOrigin}. */
  readonly testOrigin: string | undefined;
}

export type ConfigResult =
  | { readonly ok: true; readonly config: MailboxConfig }
  | { readonly ok: false; readonly problem: string };

const DEFAULT_SESSION_KEY = "agent:main:main";
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

/**
 * The only key that may be used with `testOrigin`. It is public and works nowhere, so the setting
 * cannot send a real key, or real mail, to another server.
 */
export const SYNTHETIC_API_KEY = "samva-openclaw-synthetic-key";

const readTestOrigin = (value: string): string | undefined => {
  const url = URL.parse(value);
  if (url === null || url.protocol !== "http:" || !LOOPBACK_HOSTS.has(url.hostname)) return;
  return url.origin;
};

/** Everything comes from the plugin's own entry. Environment variables are never consulted. */
export const readConfig = (raw: Readonly<Record<string, unknown>> | undefined): ConfigResult => {
  const text = (name: string): string => {
    const value = raw?.[name];
    return typeof value === "string" ? value.trim() : "";
  };
  const organizationId = text("organizationId");
  const mailboxId = text("mailboxId");
  const apiKey = text("apiKey");
  const missing = Object.entries({ organizationId, mailboxId, apiKey })
    .filter(([, value]) => value === "")
    .map(([name]) => name);
  if (missing.length > 0) return { ok: false, problem: `Set ${missing.join(", ")}.` };

  const sessionKey = text("sessionKey") || DEFAULT_SESSION_KEY;
  const agentId = /^agent:([^:\s]+):\S+$/.exec(sessionKey)?.[1];
  if (agentId === undefined) {
    return { ok: false, problem: "sessionKey must look like agent:main:main." };
  }

  const requestedOrigin = text("testOrigin");
  const testOrigin = requestedOrigin === "" ? undefined : readTestOrigin(requestedOrigin);
  if (requestedOrigin !== "" && testOrigin === undefined) {
    return { ok: false, problem: "testOrigin accepts only a loopback http:// origin." };
  }
  if ((testOrigin !== undefined) !== (apiKey === SYNTHETIC_API_KEY)) {
    return { ok: false, problem: "testOrigin works only with the synthetic test key." };
  }
  return {
    ok: true,
    config: { organizationId, mailboxId, apiKey, agentId, sessionKey, testOrigin },
  };
};
