---
packages:
  "@samva/chat-adapter": patch
---

## Ignore messages on channels the adapter cannot answer

From 0.72, `@samva/webhooks` verifies a message on a channel it does not list yet. The adapter
handles email and WhatsApp and ignores the rest, so a reply never goes out as email by mistake.
