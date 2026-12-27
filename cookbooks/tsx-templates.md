# TSX email templates

Start with a local welcome email. The preview needs no account and sends nothing.
You can also [copy a complete project](../examples/tsx-template-samva/) with a
second template and a shared component. Publishing to a managed project and
sending a real email are separate steps at the end.

## Install the authoring toolchain

Use Bun and Node.js 24 or newer. In an empty directory create `package.json`
containing `{"private":true,"type":"module"}`, then run the following.

```sh
bun add @samva/markup@^0.24.0
bun add --dev @samva/cli@^0.63.0 @samva/vite@^0.24.0 vite typescript @types/node
mkdir -p templates
```

Use the local `samva` executable from `@samva/cli`. The lockfile records which
compiler and editor you install. Keep it with the project and ignore `node_modules/`
and `.samva/`. Add this `tsconfig.json`.

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "Preserve",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "jsxImportSource": "@samva/markup/email",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "types": ["node"]
  },
  "include": ["templates"]
}
```

## Write a template

Save this custom version as `templates/welcome.tsx`. Its appearance is simpler
than the styled example's. Both use the same three required inputs and the
same `default` and `team` fixtures.

```tsx title="templates/welcome.tsx"
/** @jsxImportSource @samva/markup/email */
import { defineTemplate } from "@samva/markup";
import { Email, Section } from "@samva/markup/email";
import { jsonSchema } from "@samva/markup/input-schema";

export default defineTemplate({
  id: "welcome",
  schema: jsonSchema<{ firstName: string; workspace: string; ctaUrl: string }>({
    type: "object",
    properties: {
      firstName: { type: "string" },
      workspace: { type: "string" },
      ctaUrl: { type: "string" },
    },
    required: ["firstName", "workspace", "ctaUrl"],
    additionalProperties: false,
  }),
  fixtures: {
    default: { firstName: "Maya", workspace: "Acme", ctaUrl: "https://app.example.com" },
    team: { firstName: "Sam", workspace: "Design team", ctaUrl: "https://app.example.com/team" },
  },
  email: {
    subject: (input) => `Welcome to ${input.workspace}`,
    preheader: (input) => `Welcome aboard, ${input.firstName}`,
    body: (input) => (
      <Email>
        <Section>
          <h1>Welcome, {input.firstName}</h1>
          <p>Your workspace {input.workspace} is ready.</p>
          <a href={input.ctaUrl}>Open dashboard</a>
        </Section>
      </Email>
    ),
  },
});
```

`subject` and `preheader` belong to the `email` channel, not to `<Email>`. Plain text is derived
from the body. Every fixture is checked against the schema, and actual send input is validated
against the immutable publication schema.

## Stay inside the static profile

The compiler reads the file and never runs it, so nothing computes at send time. A body can:

- bind input values (`{input.name}`, `href={input.url}`) and build template strings;
- branch with `&&` and `?:`, using `===`, `!==`, `<`, `>`, `!`, `||` and `.length`;
- map an input list with `.map` or filter it immediately before `.map` or `.length`;
- format with `fmt.money`, `fmt.number`, `fmt.date`, `fmt.time`, `fmt.plural` and `fmt.list`,
  imported from `@samva/markup/fmt`;
- do arithmetic on bound numbers inside a formatter argument or a condition
  (`fmt.money(item.price * item.quantity, input.currency)`);
- call partials: functions from props to JSX in other project files.

To try list rendering, use the full [receipt entry](../examples/tsx-template-samva/templates/receipt.tsx)
with its [line item component](../examples/tsx-template-samva/templates/components/line-item.tsx)
and the example's theme. The rest of this guide uses only `welcome`.

Any other call, statement, hook, or import is a diagnostic with a stable code, a
`file:line:column` location, and a fix. Only `@samva/markup` and files in the project can be
imported. Compute the value in the caller and send it in the input. Read an optional field only
inside a guard. Locale and time zone are send options, not schema fields.

The local sample works without a custom theme. To add styling, use Tailwind classes. `theme.css` holds the project tokens and layers by `@import`; an
organization brand arrives with `@import "samva:brand";`. Use `bg-primary`,
`text-primary-foreground`, `bg-card`, `text-muted-foreground`, and `font-sans`.
Set button rounding with `--radius`. Dark mode overrides the same tokens, so templates use
`bg-primary` once rather than a separate `dark:bg-brand-dark` utility:

```css
@theme {
  --color-primary: #4f46e5;
  --color-primary-foreground: #ffffff;
}
@media (prefers-color-scheme: dark) {
  @theme {
    --color-primary: #a5b4fc;
    --color-primary-foreground: #0b0d10;
  }
}
```

`check` and `build` reject unreadable text or button contrast in either color scheme.

## Check, render, preview

```sh
bun run samva templates check
bun run samva templates render welcome --fixture default --offline
bun run samva templates render welcome --fixture team --format html --offline
```

The text preview should greet Maya at Acme. In the HTML, check that Sam’s
link points to `https://app.example.com/team`. If a fixture fails, check its
name and all three fields before proceeding. For screenshots and the optional
editor, run these commands.

```sh
bun run samva templates snapshot welcome --fixture default --offline
bun run samva templates dev
```

`check` type-checks, compiles every template, and renders every fixture, with `--watch` for a
continuous gate. `render` prints a fixture's subject, preheader and plain text (`--format html` for
the markup). `snapshot` writes desktop and mobile PNGs, light and dark, to `.samva/snapshots`, and
needs `playwright` or a system Chrome. `dev` starts the local visual editor with no
`vite.config.ts`; keep `.samva` gitignored. `@samva/vite` stays in the project because the CLI
loads it, and its `samvaEditor()` plugin is for custom Vite setups.

Preview is a structural canvas, not an exact Gmail, Outlook, Apple Mail, or Yahoo renderer.

## Commit and publish

Stop here for local authoring. The following steps create a remote project and
publish a template. Use Git, a signed-in CLI and an organization where you can
manage templates. Check `bun run samva org current` and the intended slug first.
For an existing project, keep its registered slug and check which application uses it before changing a schema.

For a new project, run these commands from the local example. Choose an unused
sibling directory and keep the same shell open. Save the path to the local CLI
because the managed starter supplies the authoring packages without the CLI.

The starter registers `templates/welcome.tsx`. Its original schema also requires
`workspaceUrl`, `plan` and `trialEndsAt`. The copy below replaces it in your
new project with this guide's three-field version. If you keep the original
entry, use its own fixtures and generated type for the send.

```sh
SAMVA_CLI="$PWD/node_modules/.bin/samva"
"$SAMVA_CLI" templates init --name "Welcome email" --slug welcome --dir ../welcome-email
cp templates/welcome.tsx ../welcome-email/templates/welcome.tsx
cd ../welcome-email
bun install --frozen-lockfile
"$SAMVA_CLI" templates check
"$SAMVA_CLI" templates render welcome --fixture default --offline
git diff -- templates/welcome.tsx
```

Confirm the preview and review the change. If you want to publish it, commit
only the welcome file. Check that the working tree is clean after the commit.
Use the project’s configured remote and default branch.

```sh
git add -- templates/welcome.tsx
git commit -m "Customize the welcome email"
git push origin main
"$SAMVA_CLI" templates publish templates/welcome.tsx --commit HEAD
```

Check the publication receipt for the template, entry and commit you chose.
Only a pushed commit is eligible. If the file already matches the starter,
skip the empty commit and use the existing pushed revision.

## Send a published template

In the sending application install the SDK and CLI and generate the helper
from the published catalog for the same organization.

```sh
bun add samva
bun add --dev @samva/cli@^0.63.0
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

Check the message ID for delivery in Samva. A send by slug uses the current
publication. Never supply inline subject or body fields with a template send.
Regenerate the helper after publishing. Use `--check` with the same flags
to catch drift. Use `--by id` to pin a publication. An explicit `publicationId`
or `inputContractId` requires `templateId` and you can supply only one of the two.

See [authoring templates in TSX](https://samva.dev/docs/sml/authoring-tsx)
for the managed project workflow.
