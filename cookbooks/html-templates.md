# HTML email templates

Write a welcome email and preview it with two sets of customer data. The
local steps need no Samva account and send nothing. To start with a styled
email and a receipt instead, [copy the complete example](../examples/html-template-samva/).

## Install the authoring tools

Use Bun and Node.js 24 or newer. In an empty directory, save
`{"private":true,"type":"module"}` as `package.json`, then run the following.

```sh
bun add --dev @samva/cli@^0.64.0 @samva/markup@^0.27.0 @samva/vite@^0.27.0 vite@^8.3.5
mkdir -p templates/welcome/examples
```

Keep the lockfile with the project. Ignore `node_modules/`, `.samva/`, and
`dist/` in Git. The CLI loads the editor from `@samva/vite` without a Vite
configuration file.

## Write a template

Save the following as `templates/welcome/email.html`. The title supplies the
subject, and the preheader gives inboxes a short preview. Samva derives the
plain-text email from the body.

```html
<title>Welcome to {{ workspace }}</title>
<meta name="preheader" content="Welcome aboard, {{ firstName }}" />

<h1>Welcome, {{ firstName }}</h1>
<p>Your workspace <strong>{{ workspace }}</strong> is ready.</p>
<a data-bind-href="ctaUrl">Open dashboard</a>
```

## Fill in values and conditions

Each placeholder reads one path. Use `{{ workspace }}` for text and
`data-bind-href="ctaUrl"` for the link destination. Save the input for each
preview in its own file.

`templates/welcome/examples/standard.json`

```json
{ "firstName": "Maya", "workspace": "Acme", "ctaUrl": "https://app.example.com" }
```

`templates/welcome/examples/team.json`

```json
{
  "firstName": "Sam",
  "workspace": "Design team",
  "ctaUrl": "https://app.example.com/team"
}
```

The compiler uses the template and examples to infer the three required
strings. To catch an empty dashboard link, add a rule in
`templates/welcome/inputs.json`.

```json
{
  "ctaUrl": { "type": "string", "minLength": 1 }
}
```

For an optional link, put the condition on the link itself. The
[receipt email](../examples/html-template-samva/templates/receipt/email.html)
uses `data-if="receiptUrl"` alongside `data-bind-href="receiptUrl"` to hide
the button when the URL is missing or empty. Keep the welcome link required.

Placeholders can't evaluate expressions. To format amounts or prepare a list,
put a `prepare.js` beside the email and read the result through `view`.
The compiler translates the function without executing it. Its only allowed
import is `fmt` from `@samva/markup/fmt`. See the
[receipt calculation](../examples/html-template-samva/templates/receipt/prepare.js).

## Check, render, preview

```sh
bun run samva templates check
bun run samva templates render welcome-email --fixture standard --offline
bun run samva templates render welcome-email --fixture team --format html --offline
bun run samva templates build --out dist/templates.json
```

`check` compiles every template and renders every example. An empty `ctaUrl`
makes it exit with status 1 and report the file, line, column, and a fix.
Restore the URL before rendering.

The local ID `welcome-email` comes from the directory and channel. The
`--fixture` flag selects a file in `examples/` by name. The first render should
greet Maya at Acme. In the second, look for Sam's dashboard link to
`https://app.example.com/team`. The build writes a JSON file with
`schemaVersion` set to 5.

For screenshots, install Playwright in the project or use a system Chrome.
The first command writes four PNGs to `.samva/snapshots/`, one each for
desktop and mobile in light and dark mode. The second starts the editor.
Open the URL it prints. Press Ctrl+C to stop it.

```sh
bun run samva templates snapshot welcome-email --fixture standard --offline
bun run samva templates dev
```

## Commit and publish

Stop here to keep the project local. The next command block creates a remote
project, registers `templates/welcome/email.html`, and clones the project.
Use Git and a signed-in CLI with permission to manage templates. Confirm the
organization, the slug `welcome`, and an unused sibling directory first.

Start in your local template project. Keep this shell open because the
managed starter includes the authoring packages but omits the CLI.

```sh
SAMVA_CLI="$PWD/node_modules/.bin/samva"
"$SAMVA_CLI" templates init --name "Welcome email" --slug welcome --dir ../welcome-email
```

The starter uses additional inputs such as `workspaceUrl` and `plan`. Move
the new clone's `templates/welcome/` directory outside the clone, then copy
your local `templates/welcome/` directory into its place. Merging the folders
would leave the starter's `prepare.js` and extra inputs behind.

In the new clone's root, check the replacement.

```sh
bun install --frozen-lockfile
"$SAMVA_CLI" templates check
"$SAMVA_CLI" templates render welcome-email --fixture standard --offline
```

Review the preview and all changes under `templates/welcome/`, including
deleted files. Commit those changes and push to the project's default branch.
With a clean working tree and the pushed commit checked out, run the
following command and verify the entry and commit in the publication receipt.

```sh
"$SAMVA_CLI" templates publish templates/welcome/email.html --commit HEAD
```

## Send a published template

In your sending application, install the SDK and CLI. The last command reads
the signed-in organization's published catalog and generates a typed helper.

```sh
bun add samva@^0.74.0
bun add --dev @samva/cli@^0.64.0
mkdir -p src
bun run samva templates types --by slug --out src/samva-templates.ts
```

The following `src/send-welcome.ts` makes a **real send**. Use your server key,
a [ready sender](https://samva.dev/docs/channels/email/send-an-email) and an
inbox you control. Update the example dashboard URL for your application.
If you selected a different slug, use it in `templateContent` too.

```ts
import { createClient } from "samva";

import { templateContent } from "./samva-templates";

const { SAMVA_API_KEY, SAMVA_FROM, TEST_RECIPIENT } = process.env;
if (!SAMVA_API_KEY || !SAMVA_FROM || !TEST_RECIPIENT) throw new Error("Check send settings");

const samva = createClient({ apiKey: SAMVA_API_KEY });
const receipt = await samva.email.send({
  from: { email: SAMVA_FROM },
  to: TEST_RECIPIENT,
  ...templateContent("welcome", {
    firstName: "Maya",
    workspace: "Acme",
    ctaUrl: "https://app.example.com",
  }),
  locale: "en-US",
  timeZone: "America/New_York",
});
console.log(receipt.id, receipt.status);
```

Use the message ID to check delivery in Samva. A send by slug follows the
current publication. Regenerate the helper after publishing, and omit inline
subject and body fields when sending a template.

## Move from TSX

The compiler rejects TSX source. Keep your old project for comparison and
[move the templates to HTML](https://samva.dev/docs/sml/authoring-tsx) in a
separate copy. Preserve existing IDs in `sml.json` and compare the rendered
examples before switching senders.

Published TSX versions keep sending unless an older publication needs a
brand build that was never stored. In that case, republish from HTML.
