# Email SDK example

Send one server-side email through Email SDK with `@samva/email-sdk`.
This adapter requires `@opencoredev/email-sdk@^3.0.1`; upgrade consumers on 1.x or 2.x.

## Validate without sending

Run these commands from the repository root. Bun links the local adapter, so
build it before checking the example. You can do this without an API key.

```sh
bun install
bun run --filter @samva/email-sdk build
bun --filter @samva-examples/email-sdk typecheck
bun --filter @samva-examples/email-sdk build
```

The last command bundles `dist/send.js` in the example directory. Neither
check sends email.

## Send explicitly

Copy the example configuration if you don't already have a local `.env` file.

```sh
cp examples/email-sdk/.env.example examples/email-sdk/.env
```

Replace the placeholder values in `.env`:

- `SAMVA_API_KEY` — a server-side key for the Samva account.
- `SAMVA_FROM` — a configured sender, as a bare or display-form address.
- `SAMVA_TO` — the recipient used for an explicit example send.

This command calls the configured Samva account. It is not part of build,
typecheck, or repository tests.

```sh
bun --filter @samva-examples/email-sdk send
```

Missing environment variables throw before the adapter calls Samva.

See the [Email SDK cookbook](../../cookbooks/email-sdk.md) for the supported
field and failure contract.
