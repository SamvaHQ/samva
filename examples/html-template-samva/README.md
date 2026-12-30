# HTML email templates

Preview a welcome email and a receipt locally with Bun and Node.js 24 or newer.
You can check every example and open the editor without a Samva account.

```sh
bun install
bun run templates:check
bun run dev
```

Open the URL the editor prints. Select the welcome email and switch from
`standard` to `team` to see the greeting, workspace, and dashboard link change.
Press Ctrl+C to stop the editor.

## Structure

```text
templates/
  welcome/
    email.html
    inputs.json
    examples/       standard.json, team.json
  receipt/
    email.html
    sms.txt
    prepare.js
    examples/       standard.json, no-link.json, empty.json
components/
  message-card.html
  primary-button.html
  line-item.html
starter.css
theme.css
```

Each JSON example contains the values for one message. The welcome email reads
`firstName` and `workspace` in the copy and passes `ctaUrl` to the button.
`inputs.json` requires at least one character in `ctaUrl`.

Both emails wrap their content in `<message-card>` and use `<primary-button>`
for the link. The button reads its destination from `props.href` and puts the
label in `<slot>`. To change the colors or fonts across both emails, override
the defaults from `starter.css` in `theme.css`.

The receipt's `prepare.js` formats each line amount and the order total with
`fmt.money`. The compiler translates the function without running it. Both
channels read its result as `view`. The email repeats `<line-item>` for each
entry in `view.items`, and the text message uses just the name and `view.total`.

## Render an example

The local ID combines the directory and channel. For example,
`templates/receipt/email.html` becomes `receipt-email`. Pass the JSON filename
without its extension to `--fixture`.

```sh
bun run samva templates render welcome-email --fixture standard --offline
bun run samva templates render welcome-email --fixture team --format html --offline
bun run samva templates render receipt-email --fixture standard --offline
bun run samva templates render receipt-email --fixture no-link --offline
bun run samva templates render receipt-email --fixture empty --offline
bun run samva templates render receipt-sms --fixture standard --offline
bun run build
```

The standard receipt totals $15.00. The `no-link` example omits the button,
and `empty` shows “Nothing in this order.” The text message reads “Thanks,
Maya. Your order total is $15.00.”

`sms.txt` is for local checks and rendering only. Samva template projects
register email and WhatsApp entries. The local build writes all three entries
to `dist/templates.json`.

## Publish and send

Follow [Commit and publish](../../cookbooks/html-templates.md#commit-and-publish)
from this directory. Replace the starter's entire `templates/welcome/` directory
with this example's copy. Keep the starter's shared components and theme.
For the [welcome send](../../cookbooks/html-templates.md#send-a-published-template),
use the three fields in `standard.json`.

To add the receipt, copy `templates/receipt/email.html`, `templates/receipt/prepare.js`,
`templates/receipt/examples/`, and `components/line-item.html` to the same paths
in the managed clone. Leave `sms.txt` here. In the clone, use the same shell
as the cookbook to check the result.

```sh
"$SAMVA_CLI" templates check
"$SAMVA_CLI" templates render receipt-email --fixture standard --offline
```

When you're ready to register the receipt, run the following command.
The default slug is `receipt-email`.

```sh
"$SAMVA_CLI" templates add templates/receipt/email.html
```

Review, commit, and push the receipt files to the project's default branch.
To publish that pushed commit, run the following command.

```sh
"$SAMVA_CLI" templates publish templates/receipt/email.html --commit HEAD
```
