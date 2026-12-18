# thelounge-patched

[![CI](https://github.com/mbologna/thelounge-patched/actions/workflows/ci.yml/badge.svg)](https://github.com/mbologna/thelounge-patched/actions/workflows/ci.yml)

The official [The Lounge](https://thelounge.chat) image with fixes that are
waiting to land upstream. Each fix is one script in [`patches/`](patches/),
matching one upstream pull request (open, or still to be written), so it can be
dropped as soon as a release of The Lounge includes it.

| Patch | What it fixes | Upstream | Drop when |
|---|---|---|---|
| [`irc-framework-413-reconnect.js`](patches/irc-framework-413-reconnect.js) | A network whose first connection fails (DNS not ready, a network hiccup), or whose registration fails, gives up with "will not reconnect" until a manual `/connect`. With the patch it retries with backoff. A kill within 5 seconds of registering (an aKill) is still not retried. | [kiwiirc/irc-framework#413](https://github.com/kiwiirc/irc-framework/pull/413), pin bump asked in [thelounge#5177](https://github.com/thelounge/thelounge/issues/5177) | A release of The Lounge pins an irc-framework commit that includes it |
| [`thelounge-reconnect-forever.js`](patches/thelounge-reconnect-forever.js) | The Lounge stops retrying a lost network after 30 attempts, about 1 h 50 min once the backoff reaches its 5-minute cap, and the network then stays disconnected until a manual `/connect`, even when the server is back. With the patch it keeps retrying every 5 minutes (plus jitter) for as long as the outage lasts. | None yet; a pull request that makes the limit configurable, or unlimited, is still to be written | The Lounge retries a lost network without a limit, or lets the limit be configured |
| [`thelounge-5158-type-time-index.js`](patches/thelounge-5158-type-time-index.js) | With `deletionPolicy: "statusOnly"`, the storage cleaner's query has no matching index. On a large database it blocks the event loop for minutes every 5 minutes, and IRC traffic stops. | [thelounge/thelounge#5158](https://github.com/thelounge/thelounge/pull/5158) | A release of The Lounge includes it |
| [`thelounge-sqlite-wal.js`](patches/thelounge-sqlite-wal.js) | The message log uses SQLite's rollback journal, where any reader blocks the writer. A backup or digest job reading the database makes The Lounge's writes fail with "database is locked", and those messages are lost. WAL mode lets readers and the writer run side by side. | [thelounge/thelounge#5175](https://github.com/thelounge/thelounge/pull/5175) (closes [#4773](https://github.com/thelounge/thelounge/issues/4773)) | The Lounge opens its database in WAL mode |
| [`thelounge-keep-nick.js`](patches/thelounge-keep-nick.js) | When the nick is taken at connect, The Lounge appends a digit and saves that nick, so every later connect starts from it. It takes the real nick back only if the holder quits in a shared channel. With the patch the saved nick stays the configured one and The Lounge retries it every minute, backing off to every 10 minutes, and `/nick` of that same nick no longer cancels the retry. | Covered in part by the open [thelounge/thelounge#4973](https://github.com/thelounge/thelounge/pull/4973), which keeps the saved nick but reclaims it only when the holder quits or changes nick, without retrying (related: [#4350](https://github.com/thelounge/thelounge/issues/4350), [#4816](https://github.com/thelounge/thelounge/issues/4816)) | The Lounge keeps the configured nick and retries it itself |
| [`thelounge-service-queries.js`](patches/thelounge-service-queries.js) | Every private message without a window opens a query window, so identifying to NickServ leaves a "NickServ" window behind (the server's reply, or with echo-message the client's own `IDENTIFY`, password included, which also lands in the message log), and so do bots that answer privately. With the patch, private messages from services go to the server window like notices, and the client's own message to a service, echoed back, isn't shown or stored. Nothing a service sends counts as a highlight, in any window, so NickServ's "You are now logged in as …" or a bot's "nick: invite sent" no longer notifies on every connect. Services: NickServ, ChanServ, MemoServ, OperServ, HostServ, BotServ, SaslServ, plus the nicks in `THELOUNGE_SERVICE_NICKS` (comma-separated). | [thelounge/thelounge#5176](https://github.com/thelounge/thelounge/pull/5176) | The Lounge stops opening query windows for services |
| [`thelounge-msgid-dedup.js`](patches/thelounge-msgid-dedup.js) | Servers and bouncers can send a message the client already has: ergo sends a private conversation again (an IRCv3 `chathistory` batch) when The Lounge opens the query window for a new sender, and bouncers play back their buffer on reconnect. The Lounge stores and notifies each copy, so the first private message from a new sender is logged twice, counted as two unread and notified twice, in the browser and through Web Push. With the patch, a message whose IRCv3 `msgid` matches one of the last 200 messages of its window is dropped before it is stored or notified. Messages without a `msgid` are handled as before. | [thelounge/thelounge#5178](https://github.com/thelounge/thelounge/pull/5178) | A release of The Lounge drops messages it already holds by `msgid` |
| [`thelounge-notification-network.js`](patches/thelounge-notification-network.js) | Notification titles don't name the network: Web Push says `#test (1 mention)` and the browser `bob (#test) says:`, so the same channel on two networks can't be told apart. With the patch, when the account has more than one network, both start with its name: `[Libera] #test (1 mention)`, `[Libera] bob (#test) says:`, `[Libera] New channel invite:`. With one network they are unchanged. The browser side edits the minified client bundle (`public/assets/index-*.js`), whose `.js.map` then no longer matches (it only matters for debugging the client). Tabs with the service worker load the patched client on their next load; a browser without it may keep the old client for up to a day. | [thelounge/thelounge#5179](https://github.com/thelounge/thelounge/pull/5179) | A release of The Lounge names the network in its notifications |
| [`thelounge-system-packages.js`](patches/thelounge-system-packages.js) | The Lounge loads plugins and themes only from `$THELOUNGE_HOME/packages`, the data volume, so an image can't ship any: the volume hides them. With the patch it also loads the packages listed in `/usr/local/lib/thelounge/packages/package.json` (`THELOUNGE_SYSTEM_PACKAGES` sets another directory), first, read-only. On a name in both, the image's copy loads and the volume's is skipped (a log line says so), so nothing loads twice and a copy left in the volume can't shadow the pinned version. `thelounge install`, `upgrade` and `uninstall` still manage the volume only. This image builds in [thelounge-plugin-apprise-push](https://github.com/mbologna/thelounge-plugin-apprise-push) and [thelounge-theme-chat](https://github.com/mbologna/thelounge-theme-chat) (see [Usage](#usage)). | None yet; a pull request for a second, read-only packages directory is still to be written | A release of The Lounge loads packages from a directory outside its home |

Every patch edits the installed JavaScript and stops the build if the code it
expects is no longer there, so an upstream change can't silently drop a fix.
[`patches/verify-sqlite.js`](patches/verify-sqlite.js) then opens a fresh database through The
Lounge's own storage code and fails the build unless it is in WAL mode and has
the index. [`patches/verify-keep-nick.js`](patches/verify-keep-nick.js) drives the
patched nick code with stand-ins for the IRC connection and fails the build
unless the configured nick survives a collision, and
[`patches/verify-service-queries.js`](patches/verify-service-queries.js) drives the
message handler and fails it unless service messages stay out of query windows
and never highlight. [`patches/verify-msgid-dedup.js`](patches/verify-msgid-dedup.js)
replays a private message with the same `msgid` and fails the build unless it is
stored and notified once, and
[`patches/verify-notification-network.js`](patches/verify-notification-network.js)
checks the Web Push title with one and two networks, syntax-checks the patched client
bundle and runs the code inserted into it.
[`patches/verify-reconnect.js`](patches/verify-reconnect.js) drives irc-framework's
connection with a stand-in socket and fails the build unless a failed first connect
or registration retries and an aKill does not.
[`patches/verify-reconnect-forever.js`](patches/verify-reconnect-forever.js) builds a
network's client as The Lounge does and fails the build unless 100 failed connects in a
row each schedule another attempt, none more than 5 minutes away.
[`patches/verify-system-packages.js`](patches/verify-system-packages.js) loads a stand-in
plugin and theme from a system packages directory, with a clashing copy and a package of
its own in the home directory, and fails the build unless each loads once, from the right
place; then it loads every package built into the image and checks that the theme's
stylesheet is there.

The image also upgrades dependencies whose fixed versions The Lounge 4.5.2 doesn't
ship yet (security fixes; see the Dockerfile for the list). Each fixed package
replaces the installed copy, with its own dependencies nested under it, and
[`patches/verify-deps.js`](patches/verify-deps.js) fails the build unless every one
resolves to the fixed version and still works the way The Lounge calls it: link
detection, a file upload, a client certificate, a JSON request and the socket.io
handshake.

The two SQLite patches don't add a schema migration. The Lounge refuses to start
on a database whose schema version is newer than its own, so a migration with a
new version would make it impossible to go back to the official image. The
index uses the same name as #5158's migration, which skips it once released.
WAL mode is stored in the database file and stays after you switch back.

In WAL mode, recent messages can sit in `logs/<user>.sqlite3-wal` until SQLite
copies them into the database file. A backup that copies only
`logs/<user>.sqlite3` while The Lounge runs can miss them: back up with
`sqlite3 logs/<user>.sqlite3 ".backup <file>"` or `VACUUM INTO`, or copy the
`-wal` file along with it.

## Usage

```sh
docker run -d -p 9000:9000 -v thelounge:/var/opt/thelounge \
  ghcr.io/mbologna/thelounge-patched:<version>
```

`<version>` is the newest [release](https://github.com/mbologna/thelounge-patched/releases)
without the `v` and the `+up…` part (`2.0.0` for `v2.0.0+up4.5.2`); see
[Versioning](#versioning) for the tags.

The image comes with two packages,
[thelounge-plugin-apprise-push](https://github.com/mbologna/thelounge-plugin-apprise-push)
and [thelounge-theme-chat](https://github.com/mbologna/thelounge-theme-chat),
installed in `/usr/local/lib/thelounge/packages` (outside the volume) and loaded
by `thelounge-system-packages.js`. Their versions are the `ARG` pins in the
`Dockerfile`, which Renovate bumps. The build runs `thelounge install` for
each, so a release that doesn't support this The Lounge or its Node fails the
build. The plugin does nothing until its
config, `apprise-push.json`, is in the volume (see its README); the theme is
one more choice in the settings. Install other plugins and themes into the
volume, as with the official image (`thelounge install <package>`). A copy of
one of the two in the volume is ignored (the log says so): remove it with
`thelounge uninstall <package>`.

`THELOUNGE_SERVICE_NICKS` (`-e THELOUNGE_SERVICE_NICKS=Q,X`) adds nicks to
the services whose private messages stay out of query windows.
[thelounge-plugin-apprise-push](https://github.com/mbologna/thelounge-plugin-apprise-push)
2.0 and later reads the same variable and sends no push notification for
those nicks.

## Versioning

Releases are this repository's own SemVer with the upstream The Lounge version
as build metadata: the git tag `v1.0.0+up4.5.2` is version 1.0.0 of these
patches, on The Lounge 4.5.2, read from the `FROM` line in the `Dockerfile`.
[auto-release](https://github.com/mbologna/auto-release) cuts them on Mondays
from the Conventional Commits (`feat` minor; `fix`, `perf`, `revert` patch; a
breaking change major), and a new The Lounge version releases on its own; a CVE
fix releases at once. See the
[versioning standard](https://github.com/mbologna/.github/blob/main/VERSIONING.md).

Each release builds linux/amd64 and linux/arm64 images, tagged `X.Y.Z`, `X.Y`
and `latest` (image tags can't carry the `+`). Pin `X.Y.Z@sha256:…`; the
release notes and the git tag say which The Lounge version it is.

## When to retire this image

When the table above is empty. For #413 that takes more than a merge: The Lounge
pins irc-framework to a git commit in its `package.json`
(`github:kiwiirc/irc-framework#9578e59` in v4.5.2), not to a version range.

None can be dropped yet (checked 2026-12-02; `thelounge-system-packages.js`
added 2026-12-07):

- The dependency upgrades in the Dockerfile: drop each once a The Lounge release
  ships that version or newer (linkify-it 5.0.2, node-forge 1.4.0 and lodash
  4.18.1 are on its main branch since 4.6.0-pre; node-forge 1.4.0 still leaves
  some of the CVEs 1.4.3 fixes). engine.io's nested ws 8.23.0 goes once an
  engine.io release allows ws 8.23 (6.6.12 still pins ~8.21.0).

- irc-framework merged #413 on 2026-11-19, but The Lounge still pins an older
  commit on the `max/05-01-ircv3` branch, which it needs for multiline
  (`807fa50` in v4.6.0-pre.2, from 2026-09-08, still without #413); the
  pin bump is asked in
  [thelounge#5177](https://github.com/thelounge/thelounge/issues/5177)
  ([#45](https://github.com/mbologna/thelounge-patched/issues/45)).
- #5158 is still open
  ([#46](https://github.com/mbologna/thelounge-patched/issues/46)).
- The Lounge still opens its database in rollback-journal mode; pull request
  [thelounge#5175](https://github.com/thelounge/thelounge/pull/5175)
  ([#47](https://github.com/mbologna/thelounge-patched/issues/47)).
- The Lounge still saves the fallback nick; the open pull request
  [thelounge#4973](https://github.com/thelounge/thelounge/pull/4973) fixes
  that but doesn't retry the nick
  ([#48](https://github.com/mbologna/thelounge-patched/issues/48)).
- The Lounge still opens query windows for services; pull request
  [thelounge#5176](https://github.com/thelounge/thelounge/pull/5176)
  ([#49](https://github.com/mbologna/thelounge-patched/issues/49)).
- The Lounge still stores and notifies a message replayed with a `msgid` it
  already holds; pull request
  [thelounge#5178](https://github.com/thelounge/thelounge/pull/5178)
  ([#59](https://github.com/mbologna/thelounge-patched/issues/59)).
- The Lounge's notification titles still don't name the network; pull request
  [thelounge#5179](https://github.com/thelounge/thelounge/pull/5179)
  ([#60](https://github.com/mbologna/thelounge-patched/issues/60)).
- The Lounge still gives up on a lost network after 30 attempts; no pull request
  yet ([#81](https://github.com/mbologna/thelounge-patched/issues/81)).
- The Lounge still loads packages only from its home directory, so an image
  can't build them in; no upstream issue or pull request yet
  ([#84](https://github.com/mbologna/thelounge-patched/issues/84)). Without
  this patch the two built-in packages wouldn't load.

## Related projects

- [thelounge-digest](https://github.com/mbologna/thelounge-digest): a
  scheduled digest of The Lounge's channel logs, sent through Apprise.
- [thelounge-plugin-apprise-push](https://github.com/mbologna/thelounge-plugin-apprise-push):
  push notifications for highlights and private messages through Apprise.
- [thelounge-theme-chat](https://github.com/mbologna/thelounge-theme-chat): a
  light and dark theme with digest-style messages.
