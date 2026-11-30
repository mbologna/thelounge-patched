// Build-time check of irc-framework-413-reconnect.js: drives the patched
// Connection with a stand-in transport and fails the build unless a failed
// first connect and a failed registration retry, a stable session reconnects,
// and an aKill (killed right after registering) does not.

'use strict';

const assert = require('assert');
const { EventEmitter } = require('events');
const { findFile, fail } = require('./lib');

const Connection = require(findFile('irc-framework', 'src/connection.js'));

class StandInTransport extends EventEmitter {
    connect() {}
    disposeSocket() {}
    setEncoding() {
        return true;
    }
}

try {
    const events = [];
    const conn = new Connection({ auto_reconnect: true, auto_reconnect_max_retries: 3, transport: StandInTransport });
    conn.on('reconnecting', (e) => events.push(`reconnecting ${e.attempt}`));
    conn.on('close', () => events.push('close'));
    // Schedule nothing: each step below calls connect() itself, as the retry would.
    conn.setTimeout = () => {};

    // The first connect fails (DNS not ready): retry.
    conn.connect();
    conn.transport.emit('close', new Error('getaddrinfo EAI_AGAIN'));
    assert.deepStrictEqual(events, ['reconnecting 1'], 'a failed first connect retries');

    // The socket opens but registration fails: retry, and the open socket
    // doesn't reset the budget.
    conn.connect();
    conn.transport.emit('open');
    conn.transport.emit('close');
    assert.deepStrictEqual(events.slice(1), ['reconnecting 2'], 'a failed registration retries');

    // Once the budget is used up, give up.
    conn.connect();
    conn.transport.emit('close');
    conn.connect();
    conn.transport.emit('close');
    assert.deepStrictEqual(events.slice(2), ['reconnecting 3', 'close'], 'gives up after the retry budget');

    // Registering resets the budget; a drop after a stable session reconnects.
    events.length = 0;
    conn.connect();
    conn.reconnect_attempts = 2;
    conn.transport.emit('open');
    conn.registeredSuccessfully();
    assert.strictEqual(conn.reconnect_attempts, 0, 'registration resets the retry counter');
    conn.registered = Date.now() - 10000;
    conn.transport.emit('close');
    assert.deepStrictEqual(events, ['reconnecting 1'], 'a stable session reconnects');

    // Killed within 5 s of registering (an aKill): don't retry.
    events.length = 0;
    conn.connect();
    conn.transport.emit('open');
    conn.registeredSuccessfully();
    conn.transport.emit('close');
    assert.deepStrictEqual(events, ['close'], 'an aKill is not retried');
} catch (err) {
    fail(`reconnect: ${err.message}`);
}
console.log('verified: failed connects retry with backoff, an aKill does not');
