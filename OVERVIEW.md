# Volcengine Ark Usage Source

A Paseo usage source that shows Agent Plan quota usage for one or more Volcengine Ark accounts side by side in the usage panel.

## What it does

It reports only percentage windows with reset times for the 5-hour, weekly, and monthly Agent Plan periods on each configured Ark account; it does not report absolute credit balances. The values come from `arkcli usage plan` and are read-only.

The plugin returns only percentage windows (used percentage plus reset time), so each quota appears exactly once and no absolute balance rows are emitted. Paseo's usage panel renders `windows` in its left-hand usage card.

## How it works

Each Ark account is identified by its own HOME directory, where the `arkcli` CLI stores its login state (`.arkcli` or `.arkcli-bytecloud`). The plugin resolves the `arkcli` binary, reads the account list, and runs `arkcli usage plan --format json` once per account with that account's HOME.

Accounts are configured in `~/.paseo-volc/accounts.json` as a list of `{ "label": "...", "home": "..." }` entries; `home` supports `~` expansion. When that file is absent, the plugin discovers accounts automatically: the default HOME plus every `~/.paseo-volc/*` directory that contains `.arkcli` or `.arkcli-bytecloud`, labelled by directory name.

## Setup

- Dependencies: the `@volcengine/ark-cli` CLI must be installed, and each account must be logged in under its own HOME directory.
- The plugin locates `arkcli` in this order: the two native binary layouts under `~/.npm-global/lib/node_modules/@volcengine/ark-cli`, then `arkcli` on `PATH`, then `~/.local/bin/arkcli`.
- Supported platforms: macOS and Linux. Requires Paseo `>=0.11.0`.
- Network: it only talks to Volcengine Ark through `arkcli`.

## Capabilities, data, and limits

- Reads: the local account configuration and each account's Agent Plan quota snapshot through `arkcli usage plan`.
- Sends data to: Volcengine Ark's quota API only, through `arkcli`.
- Permissions: none beyond reading local config files and running `arkcli`. It never reads or prints credentials.
- Limits: it shows Agent Plan quota snapshots only. Freshness matches `arkcli usage plan` (a 5–30 minute aggregation delay). It does not call models or incur inference cost.
