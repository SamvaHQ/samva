import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const PLUGIN_ROOT = resolve(import.meta.dirname, "../..");
const CLI = join(PLUGIN_ROOT, "node_modules/openclaw/openclaw.mjs");
const TOKEN = "synthetic-gateway-token";

export const SESSION_KEY = "agent:main:main";

/** Loopback only, so a gap in the settings below cannot become a request to the internet. */
const LOOPBACK_ONLY = [
  "(version 1)",
  "(allow default)",
  "(deny network*)",
  '(allow network-bind (local ip "localhost:*"))',
  '(allow network-inbound (local ip "localhost:*"))',
  '(allow network-outbound (remote ip "localhost:*"))',
  "(allow network* (local unix-socket))",
  "(allow network* (remote unix-socket))",
].join("\n");

const freePort = async (): Promise<number> => {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  server.close();
  await once(server, "close");
  return port;
};

export interface HistoryEntry {
  readonly role: string;
  readonly text: string;
  readonly model: unknown;
  readonly idempotencyKey: unknown;
}

/** A real OpenClaw gateway with its own home, state and configuration, and no model. */
export class Gateway {
  log = "";
  #child: ChildProcess | undefined;
  readonly #root: string;
  readonly #port: number;

  private constructor(root: string, port: number) {
    this.#root = root;
    this.#port = port;
  }

  static async create(pluginConfig: Record<string, unknown>, apiKey: string): Promise<Gateway> {
    const root = await mkdtemp(join(tmpdir(), "samva-openclaw-"));
    const gateway = new Gateway(root, await freePort());
    gateway.#apiKey = apiKey;
    await mkdir(join(root, "home"));
    await writeFile(
      join(root, "openclaw.json"),
      JSON.stringify({
        gateway: {
          mode: "local",
          port: gateway.#port,
          bind: "loopback",
          auth: { mode: "token", token: TOKEN },
        },
        update: { checkOnStart: false, auto: { enabled: false } },
        models: { catalogRefresh: { enabled: false } },
        plugins: {
          allow: ["samva"],
          load: { paths: [PLUGIN_ROOT] },
          entries: { samva: { enabled: true, config: pluginConfig } },
        },
      }),
    );
    return gateway;
  }

  #apiKey = "";

  #spawn(args: ReadonlyArray<string>): ChildProcess {
    const command = [process.execPath, CLI, ...args];
    const [program = "", ...rest] =
      process.platform === "darwin"
        ? ["/usr/bin/sandbox-exec", "-p", LOOPBACK_ONLY, ...command]
        : command;
    // Nothing is inherited, so no key or setting on this machine reaches the host.
    return spawn(program, rest, {
      cwd: this.#root,
      env: {
        PATH: "/usr/bin:/bin",
        HOME: join(this.#root, "home"),
        TMPDIR: this.#root,
        OPENCLAW_HOME: join(this.#root, "home"),
        OPENCLAW_STATE_DIR: join(this.#root, "state"),
        OPENCLAW_CONFIG_PATH: join(this.#root, "openclaw.json"),
        OPENCLAW_DISABLE_BONJOUR: "1",
        OPENCLAW_NO_AUTO_UPDATE: "1",
        OPENCLAW_NO_RESPAWN: "1",
        SAMVA_MAILBOX_KEY: this.#apiKey,
      },
    });
  }

  start(): void {
    const child = this.#spawn(["gateway"]);
    const append = (chunk: Buffer) => {
      this.log += chunk.toString("utf8");
    };
    child.stdout?.on("data", append);
    child.stderr?.on("data", append);
    this.#child = child;
  }

  async stop(signal: "SIGTERM" | "SIGKILL" = "SIGTERM"): Promise<void> {
    const child = this.#child;
    this.#child = undefined;
    if (child === undefined || child.exitCode !== null || child.signalCode !== null) return;
    child.kill(signal);
    await once(child, "close");
  }

  async dispose(): Promise<void> {
    await this.stop();
    await rm(this.#root, { recursive: true, force: true, maxRetries: 5 });
  }

  /** `admin` asks for the scope an operator needs to run `/samva`. */
  async call<T>(method: string, params: Record<string, unknown>, admin = false): Promise<T> {
    const child = this.#spawn([
      ...["gateway", "call", method, "--json", "--params", JSON.stringify(params)],
      ...["--token", TOKEN, "--port", String(this.#port)],
      ...(admin ? ["--admin"] : []),
    ]);
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (chunk) => (stdout += chunk));
    child.stderr?.on("data", (chunk) => (stderr += chunk));
    const [code] = await once(child, "close");
    if (code !== 0) throw new Error(`${method} failed: ${stderr}${stdout}`);
    return JSON.parse(stdout) as T;
  }

  async history(): Promise<ReadonlyArray<HistoryEntry>> {
    const { messages } = await this.call<{ messages: ReadonlyArray<Record<string, unknown>> }>(
      "chat.history",
      { sessionKey: SESSION_KEY },
    );
    return messages.map(({ role, content, model, idempotencyKey }) => ({
      role: String(role),
      text: Array.isArray(content)
        ? content.map(({ text }) => text ?? "").join("")
        : String(content),
      model,
      idempotencyKey,
    }));
  }

  /** Send a chat command and return the reply it adds. */
  async command(text: string, { admin } = { admin: true }): Promise<string> {
    const key = crypto.randomUUID();
    const message = { sessionKey: SESSION_KEY, message: text, idempotencyKey: key };
    await this.call("chat.send", message, admin);
    for (;;) {
      const history = await this.history();
      const sent = history.findIndex((entry) => entry.idempotencyKey === `${key}:user`);
      const answer = sent === -1 ? undefined : history[sent + 1];
      if (answer !== undefined) return answer.text;
    }
  }
}
