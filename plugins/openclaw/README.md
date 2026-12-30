# Follow a Samva mailbox in OpenClaw

Get a notice in a private OpenClaw session when email arrives in one shared mailbox.
The notice shows the message and thread IDs. It leaves out the sender, subject and body,
starts no model turn and sends no reply. Open the conversation in Samva Mail to read it.

This plugin uses the [mailbox event stream](https://samva.dev/docs/mailboxes/events).
You don't need a public webhook endpoint. If you only need tools that a model can call,
see [Samva Mail over MCP](https://samva.dev/docs/mailboxes/mcp).

## Start with read access

1. Choose a shared mailbox and note its organization and mailbox IDs. Create a restricted
   Samva API key with just `read` on that one mailbox. Leave every other resource off.
   The plugin rejects full access, access to all mailboxes and extra permissions.
2. Choose a private OpenClaw session you already use. Make sure it has a conversation
   and that only trusted operators can use the gateway. Supply the key as
   `SAMVA_MAILBOX_KEY` in the gateway environment. Keep it out of chat and source control.
3. From the repository root, pack and install the plugin with Bun, npm, Node.js 24.16 or
   later and OpenClaw 2026.12.24. Review the source first. OpenClaw asks you to confirm
   a local source and the plugin's capabilities. In a script, pass `--force` and
   `--accept-capabilities` to confirm both.

```sh
cd plugins/openclaw
bun install --frozen-lockfile
npm pack
openclaw plugins install npm-pack:./samva-openclaw-0.1.0.tgz
```

Merge this entry into your OpenClaw configuration. Replace both IDs and set `sessionKey`
to the session that should receive notices. Preserve any existing plugin settings.
If you use a plugin allowlist, include `samva`.

```json
{
  "plugins": {
    "entries": {
      "samva": {
        "enabled": true,
        "config": {
          "apiKey": "${SAMVA_MAILBOX_KEY}",
          "organizationId": "org_REPLACE_ME",
          "mailboxId": "mbx_REPLACE_ME",
          "sessionKey": "agent:main:main"
        }
      }
    }
  }
}
```

Restart the gateway and run `/samva status` as the owner. A gateway client needs the
`operator.admin` scope. Look for your mailbox ID and `Following new mail.` Notices start
with new arrivals. If a notice is waiting, check that the session exists. If the stream
loses its saved position, check Samva Mail for missed messages before running
`/samva resume`. A list of unread threads can miss mail that someone already read.

## Reply only when you intend to send

**A reply can go out immediately.** To require a second person, set a
[review policy](https://samva.dev/docs/mailboxes/approvals) on the key before you give it
`send` alongside `read`. For example, set new sends to `never` and replies to `person`.
The `send` permission itself covers both. Restart the gateway after changing the key.

Check the sender and conversation in Samva Mail first. Run the command in a private
owner chat. Your chat history may retain what you type, including the reply text.
Use the incoming message ID from the notice in both commands.

```text
/samva reply <message-id> <your reply text>
/samva receipt <message-id>
```

The plugin checks the original message and its headers before submitting a plain-text
reply in the same thread. It stops on signs of automated mail, a different reply address,
unsafe mail or unreadable headers. Review those cases in Samva Mail.

- **Held** means an authorized reviewer must decide in Samva Mail. The plugin cannot approve.
- **Queued** means the reply can proceed. **Accepted** still leaves delivery unconfirmed.
- **Denied or refused** means the reply did not go out.
- **Unknown** means it may have gone out. Check the receipt first. Repeat the original
  command with identical text only if the plugin offers that option. Otherwise reconcile
  the action in Samva Mail before doing anything else. Keep the same API key until then:
  the plugin won't repeat a request made with another key, because that could send twice.

Keep the gateway's plugin state. It tracks the stream position and one reply per original
message, including a digest of the reply text. Clearing it or switching installations
can lose that protection. Use Samva Mail for further replies.
