// Build-time check of the dependency upgrades in the Dockerfile: every package
// The Lounge resolves must be the fixed version, and each one is driven the way
// The Lounge uses it (link detection, a file upload, a certificate, a JSON body,
// a socket handshake), so an upgrade that breaks the API stops the image.

'use strict';

const http = require('http');
const path = require('path');
const { findFile, fail } = require('./lib');

const thelounge = path.dirname(findFile('thelounge', 'package.json'));
// The directory of package `name` as `from` resolves it. Packages with an
// "exports" map don't expose package.json, so walk up from the entry point.
function pkgDir(from, name) {
    let dir = path.dirname(require.resolve(name, { paths: [from] }));
    while (!dir.endsWith(path.join('node_modules', name))) {
        const up = path.dirname(dir);
        if (up === dir) fail(`cannot find the directory of ${name}`);
        dir = up;
    }
    return dir;
}
const load = (from, name) => require(pkgDir(from, name));
const versionOf = (from, name) => require(path.join(pkgDir(from, name), 'package.json')).version;

const express = pkgDir(thelounge, 'express');
const socketio = pkgDir(thelounge, 'socket.io');
const engineio = pkgDir(socketio, 'engine.io');
// The lowest version that has every fix, per place The Lounge resolves it from.
const fixed = [
    [thelounge, '@fastify/busboy', '3.2.1'],
    [thelounge, 'linkify-it', '5.0.2'],
    [thelounge, 'lodash', '4.18.0'],
    [thelounge, 'node-forge', '1.4.1'],
    [express, 'body-parser', '1.20.9'],
    [express, 'path-to-regexp', '0.1.13'],
    [socketio, 'engine.io', '6.6.12'],
    [engineio, 'ws', '8.23.0'],
    [thelounge, 'ws', '8.23.0'],
];
const parts = (v) => v.split('.').map(Number);
const older = (a, b) => {
    const [x, y] = [parts(a), parts(b)];
    for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i];
    return false;
};
for (const [from, name, min] of fixed) {
    const found = versionOf(from, name);
    if (older(found, min)) {
        fail(`${name} resolves to ${found} from ${path.basename(from)}, the fix needs ${min}`);
    }
}

// linkify-it: The Lounge's own link finder, as link previews call it.
const { findLinks } = require(findFile('thelounge', 'dist/shared/linkify.js'));
const links = findLinks('see https://example.org/x and irc://irc.libera.chat/#thelounge or example.com');
const urls = links.map((l) => l.link).join(' ');
if (urls !== 'https://example.org/x irc://irc.libera.chat/#thelounge http://example.com') {
    fail(`linkify found "${urls}"`);
}

// node-forge: the calls clientCertificate.js makes, with a smaller key.
const forge = load(thelounge, 'node-forge');
const keys = forge.pki.rsa.generateKeyPair(1024);
const cert = forge.pki.createCertificate();
cert.publicKey = keys.publicKey;
cert.serialNumber = '01';
cert.validity.notBefore = new Date();
cert.validity.notAfter = new Date(Date.now() + 86400000);
cert.setSubject([{ name: 'commonName', value: 'verify' }]);
cert.setIssuer([{ name: 'commonName', value: 'verify' }]);
cert.sign(keys.privateKey, forge.md.sha256.create());
if (!forge.pki.certificateToPem(cert).includes('BEGIN CERTIFICATE')) {
    fail('node-forge produced no certificate');
}

// lodash: one of the helpers The Lounge requires.
if (load(thelounge, 'lodash').escapeRegExp('a.b') !== 'a\\.b') {
    fail('lodash escapeRegExp');
}

// @fastify/busboy: one file, constructed as uploader.js does.
function upload() {
    return new Promise((resolve, reject) => {
        const Busboy = load(thelounge, '@fastify/busboy');
        const boundary = 'verifyboundary';
        const bb = new Busboy({
            headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
            limits: { files: 1, fileSize: 1024 },
        });
        let got = '';
        bb.on('file', (field, stream, filename) => {
            stream.on('data', (d) => (got += d));
            stream.on('end', () => (got = `${filename}:${got}`));
        });
        bb.on('finish', () => (got === 'a.txt:hello' ? resolve() : reject(new Error(`busboy read "${got}"`))));
        bb.on('error', reject);
        bb.end(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="a.txt"\r\n` +
            `Content-Type: text/plain\r\n\r\nhello\r\n--${boundary}--\r\n`);
    });
}

// express, body-parser and path-to-regexp, then engine.io and ws: one server,
// a JSON route and the socket.io handshake The Lounge's client starts with.
function server() {
    return new Promise((resolve, reject) => {
        const app = load(thelounge, 'express')();
        app.post('/echo/:name', load(express, 'body-parser').json(), (req, res) =>
            res.json({ name: req.params.name, n: req.body.n }));
        const srv = http.createServer(app);
        const { Server } = load(thelounge, 'socket.io');
        const io = new Server(srv);
        srv.listen(0, '127.0.0.1', async () => {
            const base = `http://127.0.0.1:${srv.address().port}`;
            try {
                const echo = await (await fetch(`${base}/echo/x`, {
                    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"n":1}',
                })).text();
                if (echo !== '{"name":"x","n":1}') throw new Error(`express echoed ${echo}`);
                const open = await (await fetch(`${base}/socket.io/?EIO=4&transport=polling`)).text();
                if (!open.startsWith('0{"sid"')) throw new Error(`engine.io handshake answered ${open}`);
                resolve();
            } catch (e) {
                reject(e);
            } finally {
                io.close();
                srv.close();
            }
        });
    });
}

upload().then(server).catch((e) => fail(e.message));
