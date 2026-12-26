---
packages:
  "@samva/email-sdk": patch
---

## Avoid a duplicate email when a send is still running

If a request times out and its retry finds the first one still running, the error now has
`delivery: "unknown"` instead of `"not_sent"`. Email SDK then stops before a fallback adapter
sends the same email again.
