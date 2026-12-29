# TSX templates

Author Samva emails as an ordinary TSX project: two `defineTemplate` entries, a project theme, and
the Samva CLI loop for checking, rendering, previewing, and publishing them. The project pins
`@samva/markup@^0.24.0`, `@samva/vite@^0.24.0`, and `@samva/cli@^0.63.0`, the toolchain a customer
installs.

```sh
bun install
bun run templates:check
bun run dev
```

`bun run dev` runs `samva templates dev`, the local visual editor. It needs no `vite.config.ts`.
Open the URL it prints, choose a fixture, and edit `templates/welcome.tsx`; supported visual edits
update the authored TSX.

## Structure

```text
templates/welcome.tsx             a custom welcome email with three input fields
templates/receipt.tsx             .map, &&, ?: and fmt.money in the static profile
templates/components/line-item.tsx  a partial: props to JSX, inlined by the compiler
starter.css                       the project's look as Tailwind v4 theme variables
theme.css                         imports starter.css; its own @theme overrides win
```

A template default-exports `defineTemplate({ id, schema, fixtures, email })`. The `email` channel
holds `subject`, an optional `preheader`, and the `body`. The compiler reads the file and never runs
it, so a body binds input values, uses `&&` and `?:`, maps over input lists, and calls `fmt.*` (with arithmetic on bound numbers inside its arguments);
compute anything else in the caller and send it in the input. Only `@samva/markup` and files in
this project can be imported.

## Check, render, look

```sh
bun run samva templates check
bun run samva templates render welcome --fixture default --offline
bun run samva templates render receipt --fixture default --offline
bun run samva templates render welcome --fixture team --format html --offline
bun run samva templates snapshot welcome --fixture default --offline
```

`check` type-checks, compiles every template, and renders every fixture; it exits `1` with located
findings when a template leaves the static profile or a fixture breaks the schema. `render` prints a
fixture's subject, preheader, and plain-text body. `snapshot` writes desktop and mobile PNGs, light
and dark, to `.samva/snapshots`, and needs `playwright` in the project or a system Chrome.
`bun run typecheck` is the TypeScript-only gate, and `bun run build` writes the compiled artifact to
`dist/templates.json`.

The `welcome` template here takes `firstName`, `workspace` and `ctaUrl`.
The managed starter at the same path has additional fields. To keep it, render
its own fixtures and use its generated input type.

## Publish and send

Stop after the offline checks to keep the examples local. To publish, follow
the [managed project walkthrough](../../cookbooks/tsx-templates.md#commit-and-publish)
using this directory as the starting point. After `templates init` and before
checking the welcome email, copy `starter.css` and `theme.css` from this
example into the new project. Review and stage those files with the welcome
entry if they changed. The starter already registers `templates/welcome.tsx`.

Keep the shell with `SAMVA_CLI` set to the executable from the example. To add the second email, copy `templates/receipt.tsx` and
`templates/components/line-item.tsx` to the same paths in the managed clone.
Run the checks there before registering or publishing anything.

```sh
"$SAMVA_CLI" templates check
"$SAMVA_CLI" templates render receipt --fixture default --offline
```

When you are ready to register and publish the receipt, confirm its destination
and review the files. These commands assume the project's branch is `main`.

```sh
"$SAMVA_CLI" templates add templates/receipt.tsx
git add -- templates/receipt.tsx templates/components/line-item.tsx
git commit -m "Add the receipt email"
git push origin main
"$SAMVA_CLI" templates publish templates/receipt.tsx --commit HEAD
```

For the [typed welcome send](../../cookbooks/tsx-templates.md#send-a-published-template),
use all three fields from the `default` fixture. The link comes from `ctaUrl`.
