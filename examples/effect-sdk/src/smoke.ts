import { readSamvaConfig } from "./config";
import { renderMessageHtml } from "./html";
import { createFetchHandler } from "./server";

const escaped = renderMessageHtml(`Hello <Ada> & "team"`);
if (escaped !== "<p>Hello &lt;Ada&gt; &amp; &quot;team&quot;</p>") {
  throw new Error(`HTML escaping smoke failed: ${escaped}`);
}

try {
  readSamvaConfig({});
  throw new Error("Missing SAMVA_API_KEY smoke failed.");
} catch (error) {
  if (!(error instanceof Error) || !error.message.includes("SAMVA_API_KEY is not set")) {
    throw error;
  }
}

const route = createFetchHandler(
  { apiKey: "fixture", baseUrl: "http://127.0.0.1:1" },
  {
    SAMVA_SEND_TOKEN: "fixture",
    SAMVA_FROM: "sender@example.com",
    CONTACT_TO: "team@example.com",
  },
);
const rejected = JSON.stringify({ to: "other@example.com", subject: "Hello", message: "Test" });
const cases = [
  [401, rejected, ""],
  [400, "null", "fixture"],
  [403, rejected, "fixture"],
] as const;
await Promise.all(
  cases.map(async ([status, body, token]) => {
    const response = await route.fetch(
      new Request("http://localhost/", {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
        body,
      }),
    );
    if (response.status !== status) throw new Error(`Expected ${status}, got ${response.status}`);
  }),
);

console.log("Effect SDK example smoke checks passed.");
