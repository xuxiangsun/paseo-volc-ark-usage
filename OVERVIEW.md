# Volcengine Ark Usage Source

A Paseo usage source that shows Agent Plan quota usage for one or more Volcengine Ark accounts side by side in the usage panel.

## What it does

It reports only percentage windows with reset times for the 5-hour, weekly, and monthly Agent Plan periods on each configured Ark account; it does not report absolute credit balances. The values come from `arkcli usage plan` and are read-only.

The plugin returns only percentage windows (used percentage plus reset time), so each quota appears exactly once and no absolute balance rows are emitted. Paseo's usage panel renders `windows` in its left-hand usage card.

## How it works

Each Ark account is identified by its own HOME directory, where the `arkcli` CLI stores its login state (`.arkcli` or `.arkcli-bytecloud`). For each account, the plugin runs `arkcli auth whoami --format json` with that account's HOME and displays the returned name, falling back to user ID and then the configured label. Duplicate labels are disambiguated. Identity lookups have a 5-second timeout, cache successes for 5 minutes and failures for 60 seconds, and fail independently per account.

The plugin separately runs `arkcli usage plan --format json` with the same HOME to read that account's quota. Accounts are configured in `~/.paseo-volc/accounts.json` as a list of `{ "label": "...", "home": "..." }` entries; `home` supports `~` expansion, and `label` is the fallback display name. When that file is absent, the plugin discovers accounts automatically: the default HOME plus every `~/.paseo-volc/*` directory that contains `.arkcli` or `.arkcli-bytecloud`, using the default or directory name as the fallback label.

## Setup

- Dependencies: the `@volcengine/ark-cli` CLI must be installed, and each account must be logged in under its own HOME directory.
- The plugin locates `arkcli` in this order: the two native binary layouts under `~/.npm-global/lib/node_modules/@volcengine/ark-cli`, then `arkcli` on `PATH`, then `~/.local/bin/arkcli`.
- Supported platforms: macOS and Linux. Requires Paseo `>=0.11.0`.
- Network: it only talks to Volcengine Ark through `arkcli`.

## Capabilities, data, and limits

- Reads: the local account configuration, each account's name or user ID through `arkcli auth whoami`, and its Agent Plan quota snapshot through `arkcli usage plan`.
- Sends data to: Volcengine Ark through `arkcli` for identity and quota queries; the plugin calls no other external service.
- Permissions: none beyond reading local config files and running `arkcli`. It does not print credentials.
- Limits: it shows Agent Plan quota snapshots only. Quota freshness matches `arkcli usage plan`; identity labels use the caches described above. It does not call models or incur inference cost.
