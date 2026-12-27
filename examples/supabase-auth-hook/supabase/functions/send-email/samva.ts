import type { SamvaClient } from "./types.ts";

export class SamvaSendError extends Error {
  override readonly name = "SamvaSendError";
}

/**
 * Sends with Deno's built-in `fetch`. Errors carry the HTTP status at most, never the response
 * body, the rendered email, or the API key.
 */
export function createSamvaClient(apiKey: string): SamvaClient {
  return {
    messages: {
      async send(input) {
        const response = await fetch("https://api.samva.dev/v1/messages", {
          method: "POST",
          headers: { "x-api-key": apiKey, "Content-Type": "application/json" },
          body: JSON.stringify(input),
          // Never follow a redirect with the API key attached.
          redirect: "error",
        }).catch(() => null);
        if (!response) throw new SamvaSendError("Could not reach Samva");
        if (!response.ok) throw new SamvaSendError(`Samva returned HTTP ${response.status}`);
      },
    },
  };
}
