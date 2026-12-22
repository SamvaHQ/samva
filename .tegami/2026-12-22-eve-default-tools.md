---
packages:
  "@samva/eve": patch
---

## Turn off Eve's default tools for customer mail

The README now sets `defaultTools: false` in `agent/agent.ts`. Eve otherwise gives every agent shell, file, web, and subagent tools, which a Samva approval rule does not cover. Add the setting to an existing agent that answers customers, then add back only the tools it needs.
