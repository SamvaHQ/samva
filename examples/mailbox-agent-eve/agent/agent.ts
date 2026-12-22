import { defineAgent } from "eve";
import { anthropic } from "eve/models/anthropic";

export default defineAgent({
  // Any model Eve supports can replace this line. `anthropic()` reads ANTHROPIC_API_KEY.
  model: anthropic("claude-opus-5-5"),
  // Strangers write to this agent. Eve's default tools include a shell and web access, which an
  // approval rule on the mailbox does not cover, so the agent gets only Samva's mailbox tools.
  defaultTools: false,
});
