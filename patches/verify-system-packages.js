// Build-time check of thelounge-system-packages.js. Loads packages through The
// Lounge's own loader, as it does at startup, and fails the build unless:
//
// - fixture: a plugin and a theme in a system packages directory load from
//   there, a home package still loads, and a home copy of a system package is
//   neither loaded nor required, so nothing loads twice;
// - image: every package built into the image (/usr/local/lib/thelounge/packages,
//   or THELOUNGE_SYSTEM_PACKAGES) loads from there, and a theme's stylesheet
//   is there to serve.
//
// Each check runs in its own node process: the loader keeps its state in
// module variables.

'use strict';

const assert = require('assert');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { findFile, fail } = require('./lib');

function writePackage(dir, name, thelounge, code) {
    const pkgDir = path.join(dir, 'node_modules', name);
    fs.mkdirSync(pkgDir, { recursive: true });
    // A theme has no code: like published themes, its main is package.json.
    const main = code ? 'index.js' : 'package.json';
    fs.writeFileSync(path.join(pkgDir, 'package.json'), JSON.stringify({ name, version: '1.0.0', main, thelounge }));
    fs.writeFileSync(path.join(pkgDir, code ? 'index.js' : 'theme.css'), code || 'body {}\n');
}

function writePackagesJson(dir, names) {
    fs.mkdirSync(path.join(dir, 'node_modules'), { recursive: true });
    const dependencies = Object.fromEntries(names.map((name) => [name, '1.0.0']));
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ private: true, dependencies }));
}

// A plugin that records where it was loaded from.
function plugin(origin) {
    return `module.exports = { origin: ${JSON.stringify(origin)}, onServerStart() { (globalThis.verifyLoaded ||= []).push(${JSON.stringify(origin)}); } };\n`;
}

// Points The Lounge at a fresh home directory and returns its loader.
function loader() {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'thelounge-verify-'));
    process.env.THELOUNGE_HOME = home;
    const config = require(findFile('thelounge', 'dist/server/config.js')).default;
    config.setHome(home);
    const packagesDir = config.getPackagesPath();
    if (!fs.existsSync(path.join(packagesDir, 'package.json'))) {
        writePackagesJson(packagesDir, []);
    }
    return {
        home,
        config,
        packages: require(findFile('thelounge', 'dist/server/plugins/packages/index.js')).default,
        themes: require(findFile('thelounge', 'dist/server/plugins/packages/themes.js')).default,
    };
}

function fixture() {
    const system = fs.mkdtempSync(path.join(os.tmpdir(), 'thelounge-verify-system-'));
    process.env.THELOUNGE_SYSTEM_PACKAGES = system;
    writePackagesJson(system, ['verify-plugin', 'verify-theme']);
    writePackage(system, 'verify-plugin', {}, plugin('system'));
    writePackage(system, 'verify-theme', { type: 'theme', css: 'theme.css', name: 'Verify' });

    const { home, config, packages, themes } = loader();
    const homePackages = config.getPackagesPath();
    writePackagesJson(homePackages, ['verify-plugin', 'verify-home']);
    writePackage(homePackages, 'verify-plugin', {}, plugin('home copy'));
    writePackage(homePackages, 'verify-home', {}, plugin('home'));

    packages.loadPackages();

    assert.deepStrictEqual(globalThis.verifyLoaded, ['system', 'home'],
        'the system plugin and the home-only plugin each load once, the home copy never');
    assert.strictEqual(packages.getPackage('verify-plugin').origin, 'system', 'the system copy wins');
    assert.strictEqual(packages.getPackage('verify-home').origin, 'home', 'home packages still load');
    const homeCopy = path.join(homePackages, 'node_modules', 'verify-plugin');
    assert.ok(!Object.keys(require.cache).some((file) => file.startsWith(homeCopy)), 'the home copy is never required');
    const theme = themes.getByName('verify-theme');
    assert.ok(theme, 'the system theme is registered');
    assert.strictEqual(theme.filename, path.join(system, 'node_modules', 'verify-theme', 'theme.css'),
        'the theme is served from the system directory');
    assert.strictEqual(config.getPackageModulePath('verify-home'), path.join(homePackages, 'node_modules', 'verify-home'));

    fs.rmSync(system, { recursive: true, force: true });
    fs.rmSync(home, { recursive: true, force: true });
    return 'fixture: system plugin and theme load from the system directory, the home copy is skipped, home-only packages load';
}

function image() {
    const { home, config, packages, themes } = loader();
    const system = config.getSystemPackagesPath();
    const names = config.getSystemPackages();
    assert.ok(names.length > 0, `${system}/package.json lists no packages`);
    packages.loadPackages();
    const loaded = [];
    for (const name of names) {
        assert.ok(packages.getPackage(name), `${name} did not load (see the log above)`);
        const dir = config.getPackageModulePath(name);
        assert.strictEqual(path.dirname(path.dirname(dir)), system, `${name} resolves outside ${system}`);
        const { version, thelounge } = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
        if (thelounge.type === 'theme') {
            const theme = themes.getByName(encodeURIComponent(name));
            assert.ok(theme && fs.existsSync(theme.filename), `${name}: stylesheet ${theme && theme.filename} is missing`);
        }
        loaded.push(`${name}@${version}`);
    }
    fs.rmSync(home, { recursive: true, force: true });
    return `image: ${loaded.join(', ')} load from ${system}`;
}

const checks = { fixture, image };
const which = process.argv[2];
if (which) {
    try {
        console.log(`verified: ${checks[which]()}`);
    } catch (e) {
        fail(`${which}: ${e.message}`);
    }
} else {
    for (const check of Object.keys(checks)) {
        try {
            execFileSync(process.execPath, [__filename, check], { stdio: 'inherit' });
        } catch {
            fail(`verify-system-packages.js ${check} failed`);
        }
    }
}
