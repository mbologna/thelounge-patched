// Build-time check of thelounge-reconnect-forever.js: builds a network's
// irc-framework client the way The Lounge does, then drives a Connection with
// its options through 100 failed connects, well past the stock budget of 30.
// Each must schedule another attempt, at most 5 minutes (plus jitter) away.

'use strict';

const assert = require('assert');
const { EventEmitter } = require('events');
const { findFile, fail } = require('./lib');

const Network = require(findFile('thelounge', 'dist/server/models/network.js')).default;
const Connection = require(findFile('irc-framework', 'src/connection.js'));

class StandInTransport extends EventEmitter {
    connect() {}
    disposeSocket() {}
    setEncoding() {
        return true;
    }
}

try {
    const network = new Network({ name: 'test', host: 'irc.example.org', port: 6697, nick: 'test' });
    network.createIrcFramework({ idMsg: 1, idChan: 1, manager: {}, config: {}, name: 'test', emit() {}, save() {} });
    const options = network.irc.options;
    assert.strictEqual(options.auto_reconnect_max_retries, Infinity, 'The Lounge sets no retry limit');

    const waits = [];
    let closed = false;
    const conn = new Connection({ ...options, transport: StandInTransport });
    conn.on('reconnecting', (e) => waits.push(e.wait));
    conn.on('close', () => (closed = true));
    // Schedule nothing: the loop calls connect() itself, as the retry would.
    conn.setTimeout = () => {};
    for (let i = 0; i < 100; i++) {
        conn.connect();
        conn.transport.emit('close', new Error('ECONNREFUSED'));
    }
    assert.strictEqual(closed, false, 'never gives up');
    assert.strictEqual(waits.length, 100, 'every failure schedules another attempt');
    assert.strictEqual(conn.auto_reconnect_max_wait, 300000, 'the backoff caps at 5 minutes');
    assert.ok(waits.every((w) => w <= conn.auto_reconnect_max_wait + 6000), 'the wait stays under the cap');
} catch (err) {
    fail(`reconnect forever: ${err.message}`);
}
console.log('verified: a lost network retries without a limit, every 5 minutes at most');
