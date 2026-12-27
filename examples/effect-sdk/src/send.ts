import { Effect } from "effect";
import { Client, Email } from "samva/effect";

import { readSamvaConfig } from "./config";
import { renderMessageHtml } from "./html";

interface SendArgs {
  readonly to: string;
  readonly subject: string;
  readonly message: string;
}

function readOption(args: ReadonlyArray<string>, name: string): string | undefined {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

function readSendArgs(args: ReadonlyArray<string>): SendArgs {
  return {
    to: readOption(args, "--to") ?? "ada@example.com",
    subject: readOption(args, "--subject") ?? "Hello from Samva + Effect",
    message:
      readOption(args, "--message") ?? "This email was sent with the Effect-native Samva SDK.",
  };
}

const options = readSendArgs(Bun.argv.slice(2));

const from = Bun.env.SAMVA_FROM?.trim();
if (!from) throw new Error("Set SAMVA_FROM to an authorized sender.");

const program = Email.send({
  from: { email: from },
  to: options.to,
  subject: options.subject,
  html: renderMessageHtml(options.message),
  text: options.message,
}).pipe(
  Effect.provide(Client.layerFetch(readSamvaConfig())),
  Effect.match({
    onFailure: (error) => {
      console.error("Samva send failed:", error instanceof Error ? error.name : "SendError");
      process.exitCode = 1;
    },
    onSuccess: (message) => {
      console.log("Accepted message:", { id: message.id, status: message.status });
    },
  }),
);

await Effect.runPromise(program);
