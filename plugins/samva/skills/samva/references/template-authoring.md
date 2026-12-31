# Template authoring

Start with the project, the user's brief and a named example. Preserve the parts the
user likes. Check the sender's data requirements and the other messages that might change
before applying an edit to shared source.

- In a checkout, inspect `templates/`, `components/`, `theme.css` and `sml.json` if present.
  In a Samva workspace, read `entryPath`, the current files, revision, remote head and conflicts.
- For a new design, use the closest gallery entry or an existing sibling message. With
  MCP, `templates_suggest` finds designs and `templates_create_from_brief` creates a project.
  Specify the channel. Read `templates_design_guide` where available.
- A local SML project needs no account. For the exact forms and fixes, read the installed
  `@samva/markup/contract.json`, `generated/reference.md` and the `sml` skill. Over MCP
  read `samva://guide/template-editor`, `samva://reference/sml` and `samva://reference/contract`.
- Never put customer data, real tokens or a working reset URL in examples or screenshots.
  Confirm scope and authorization before creating, publishing, submitting or sending.

## Write a message

In `templates/shipped/email.html`, the title is the subject. A preheader can also
appear first in plain text. Give it something different to say.

```html
<title>Order {{ order.number }} has shipped</title>
<h1>On the way</h1>
<p>Hi {{ firstName }}, your order has left our warehouse.</p>
<a data-if="order.trackingUrl" data-bind-href="order.trackingUrl">Track order</a>
<p>Need help? Reply to this email.</p>
```

Save `templates/shipped/examples/standard.json`.

```json
{
  "firstName": "Maya",
  "order": { "number": "A-1042", "trackingUrl": "https://example.com/orders/A-1042" }
}
```

Add `examples/no-tracking.json` with a different order and no URL. Confirm that the
link disappears, the subject names the new order and the reader can still reply.
Use the fixture names returned by the project. A reporting tool may call an example a
fixture. The canonical welcome starter uses `standard` and `team`.

## Locate the right edit

- Change the copy at the caller to affect one email. Put a shared frame or button in
  `components/shop-frame.html` or `components/shop-button.html`. A component receives
  `props` and places its caller's content at `<slot></slot>`.
- Use `data-bind-href="order.trackingUrl"` to pass a URL. Inside the component read it
  with `data-bind-href="props.href"`. Use `data-if` on the same path for optional content.
  Zero, false and blank text hide the element. Prepare a presence flag and a defaulted
  value separately if you must show zero.
- Repeat rows with `data-each="item in order.items"` and `data-key="item.id"`. Verify a
  unique, stable key before relying on it after a reorder. Changing the component or row
  markup changes all matching rows. Editing example data changes the preview input.
- Write paths in placeholders. Use a synchronous `prepare.js` beside the entry for
  grouping, counting and formatting and read its result through `view.*`. Send prices,
  entitlements, business decisions and timestamps from the caller. Never execute uploaded
  JavaScript or import the project's tooling into a hosted workspace.
- Keep class names literal. Pair `bg-primary` with `text-primary-foreground`. Check
  `adaptations` and client findings when using grid or flex. Use a real HTML link for the
  action. Check spacing at phone width, in dark mode and with images hidden.
- A project can load its default brand from `theme.css` with `@import "samva:brand";`
  or name one with `@import "samva:brand/<slug>";`. The built-in logo and footer are
  `<brand-logo></brand-logo>` and `<brand-footer></brand-footer>`. Project components
  with those names take precedence. Keep local asset paths relative to source files.
  Use absolute HTTPS addresses in JSON examples.

## Preserve the input contract

Start with realistic examples. A field read without a guard can become required from a
single example. Declare an exception in `inputs.json` or keep the complete existing
contract in `schema.json`. Never put both beside the same entry. An optional field
can be omitted. A nullable one accepts null. Test both independently, plus zero, a
wrong type, an extra key, a long value, an empty list and enough rows to reach any limit.

Use `<html data-input-schema="full">` with `schema.json` when an email must validate
fields it never displays. Test a missing required field and an unexpected key. For a
variable document language, declare the allowed tags and bind `lang` on `<html>`. Keep
CSS literal and bind individual properties such as `data-bind-style-color="order.ink"`.
Preview both a supplied color and the static fallback.

```sh
bunx --no-install sml inspect shipped --inputs
bunx --no-install sml inspect shipped/email --target action --json
bunx --no-install sml contract --json > before.json
bunx --no-install sml build --out before
```

Use a disposable output directory or keep comparison files outside the tracked
checkout. Inspect the source location and revision, then preview the edit. A local
patch carries `template`, `revision`, `file` and `replacements`. Each replacement has
`start`, `end`, `before` and `after` from the source you inspected.

```sh
bunx --no-install sml edit --patch patch.json --dry-run --json
```

Check the affected entries, `sender-input-changed` findings and any proposed repair.
Review remaining restrictions before applying a repair. If the revision is stale, inspect
the current value and rebuild the patch. After applying an authorized edit, run these checks.

```sh
bunx --no-install sml check --examples --json
bunx --no-install sml compare before
bunx --no-install sml contract --against before.json
```

Read project, template and example findings. Treat a failed comparison as unknown.
Inspect generated cases even on exit zero. A refused input may be expected. A failure
after validation needs investigation. A rendered blank can still break the design.
Replay a case with `sml check shipped --replay <case-id>`. Save a useful case with
`sml edit shipped --keep <case-id> --as <new-name>` only if it belongs in the project.
Recheck the input contract after saving it.

## Work in Samva

1. Discover the template with `templates_list` or `templates_get`. Open the project
   with `templates_open_workspace`. For a new default project, edit
   `templates/welcome/email.html` in place. Respect its `sml.json` pin.
2. Use `templates_patch_workspace` with `expectedRevision` and complete replacement
   files. A null content value deletes that file. Reopen the workspace if the remote
   head moved. Resolve conflicts explicitly. Preserve unsaved work.
3. Call `templates_check_workspace` with the revision the patch returned. A successful
   response can include a null declaration and diagnostics. Repair them before saving.
   Inspect all affected messages when changing a component, theme or example.
4. Use `templates_render_fixture` and `templates_snapshot_fixture` with a reported
   fixture. Check subject, preheader, plain text, link destinations, images and the
   phone and dark previews. Report which examples and clients you actually saw.
5. With approval, use `templates_save_workspace` against the reviewed revision and
   expected head. Use the receipt's commit and revision for `templates_publish` only
   when publication is in scope. Publishing selects the version for future sends.
   For the SDK sequence see [the example](https://samva.dev/docs/sml/create-and-publish-from-code).
6. In a Samva checkout use `samva templates check --json`, `samva templates render` and
   `samva templates snapshot`. Check, commit and push reviewed source before publishing.
   A credential helper uses the signed-in Samva CLI.

## IDs, channels and upgrades

- A local entry's ID comes from the path unless `sml.json` pins it. Each channel and
  language needs a unique ID. A Samva registration has a separate `tmpl_...` ID and
  slug. Use `templates_add_entry` for a new entry and `templates_move_entry` for a
  moved one. Keep its channel fixed and update the pin when the file moves. Verify that
  every pin names a file and no two entries share an ID.
- Place `whatsapp.html` beside the email for a shared event. Keep the review samples
  in `whatsapp.review.json` and use `examples/` for previews. Check the registered
  handle, language, fixed content, placeholder order, button suffixes and approval on the
  sending account. Supply raw values for new dynamic link suffixes. Samva requires
  review samples and supports a subset of the forms you can preview locally. A local
  `sms.txt` has no Samva project registration.
- Use `templates_families_create` and `templates_families_attach` to group channel
  variants in Samva. Each publishes separately. Select a translated entry explicitly.
  A formatting locale does not choose a different publication.
- For `legacy-tsx-template`, follow the [upgrade guide](https://samva.dev/docs/sml/authoring-tsx).
  Preserve IDs and compare old examples, sender requirements and destination URLs. Keep
  TSX out of the template project. Do not change a separate React application's files.

## Preview before delivery

Render the chosen publication with representative input. Use `samva templates types`
for published sender types. A send names either `templateSlug` or `templateId` and passes
`templateData`. When the template or account lacks a sender default, pass a ready Samva
address or a verified sender as `from`.
Check account and namespace. A shared template using the default brand can look different
in another namespace. A browser screenshot proves the preview you saw. Identify real
client captures separately. A live send requires its own authorization.
