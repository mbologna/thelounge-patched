// Retry a lost network for as long as it takes, not 30 times.
//
// The Lounge creates every network's irc-framework client with
// auto_reconnect_max_retries: 30. The backoff reaches its 5-minute cap at the
// 9th attempt, so the 30 attempts last about 1 h 50 min; then The Lounge gives
// up and the network stays disconnected until a manual /connect, even once the
// server is back. oscar's BitlBee was down for 6 hours on 2026-12-15, and its
// network never came back by itself. Running as a bouncer, The Lounge should
// keep trying: with the patch it retries every 5 minutes (plus jitter) until
// the server answers. irc-framework replaces only a missing or zero budget
// with its default, and the lobby's message shows the attempt alone.
//
// Upstream: none yet; a pull request that makes the budget configurable, or
// unlimited, is still to be written.
//
// Drop when: The Lounge retries a lost network without a limit, or lets the
// limit be configured.

'use strict';

const { findFile, patchFile } = require('./lib');

patchFile(findFile('thelounge', 'dist/server/models/network.js'), 'reconnect without a limit', (replaceOnce) => {
    replaceOnce(
        'retry budget',
        '            auto_reconnect_max_retries: 30,',
        '            auto_reconnect_max_retries: Infinity,'
    );
});
