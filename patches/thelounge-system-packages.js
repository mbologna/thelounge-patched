// Loads packages (plugins and themes) from a read-only directory in the image
// as well as from $THELOUNGE_HOME/packages. No upstream pull request yet.
//
// The Lounge loads packages only from $THELOUNGE_HOME/packages, which in a
// container is the data volume, so an image can't ship a plugin: the volume
// mounted on /var/opt/thelounge hides anything built into that path. Plugins
// then have to be installed into the volume at runtime, outside the image's
// build, its checks and its version.
//
// With the patch, the packages listed in the "dependencies" of
// /usr/local/lib/thelounge/packages/package.json (THELOUNGE_SYSTEM_PACKAGES
// sets another directory) load first, from its node_modules, laid out the way
// `thelounge install` lays out the home directory. Then the home packages
// load, except a name the image already provides: the image's copy wins, and
// the home copy is skipped with a log line, so a package never loads twice and
// a copy left in the volume can't shadow the version the image pins. Themes and
// the files a package publishes are served from wherever it loaded. A package
// keeps its persistent storage directory in the home directory, the only
// writable one. `thelounge install`, `upgrade`, `uninstall` and `outdated`
// still act on the home directory only. Without the directory (the stock
// image) nothing changes.
//
// Drop when: a release of The Lounge loads packages from a second, read-only
// directory itself. Not before: until then the plugins go back into the volume.

'use strict';

const { findFile, patchFile } = require('./lib');

// No upstream pull request yet: the error names the upstream sources to compare.
const UPSTREAM = 'thelounge/thelounge src/config.ts and src/plugins/packages/index.ts';

patchFile(findFile('thelounge', 'dist/server/config.js'), UPSTREAM, (replaceOnce) => {
    replaceOnce(
        'package path',
        [
            '    getPackageModulePath(packageName) {',
            '        return path_1.default.join(this.getPackagesPath(), "node_modules", packageName);',
            '    }',
        ].join('\n'),
        [
            '    // thelounge-patched: packages built into the image, read-only, loaded',
            '    // before the home ones; a name found here wins over the home copy.',
            '    getSystemPackagesPath() {',
            '        return process.env.THELOUNGE_SYSTEM_PACKAGES || "/usr/local/lib/thelounge/packages";',
            '    }',
            '    getSystemPackages() {',
            '        if (this._systemPackages === undefined) {',
            '            try {',
            '                const json = JSON.parse(fs_1.default.readFileSync(path_1.default.join(this.getSystemPackagesPath(), "package.json"), "utf-8"));',
            '                this._systemPackages = Object.keys(json.dependencies || {});',
            '            }',
            '            catch {',
            '                this._systemPackages = [];',
            '            }',
            '        }',
            '        return this._systemPackages;',
            '    }',
            '    getPackageModulePath(packageName) {',
            '        const base = this.getSystemPackages().includes(packageName) ? this.getSystemPackagesPath() : this.getPackagesPath();',
            '        return path_1.default.join(base, "node_modules", packageName);',
            '    }',
        ].join('\n')
    );
});

patchFile(findFile('thelounge', 'dist/server/plugins/packages/index.js'), UPSTREAM, (replaceOnce) => {
    replaceOnce(
        'load system packages first',
        [
            '    const packages = getEnabledPackages(packageJson);',
            '    packages.forEach(loadPackage);',
        ].join('\n'),
        [
            '    // thelounge-patched: the image\'s packages first; a home copy of one is skipped.',
            '    const systemPackages = config_1.default.getSystemPackages();',
            '    systemPackages.forEach(loadPackage);',
            '    const packages = getEnabledPackages(packageJson);',
            '    packages.forEach((packageName) => {',
            '        if (systemPackages.includes(packageName)) {',
            '            log_1.default.info(`Package ${chalk_1.default.bold(packageName)} is built into the image (${config_1.default.getSystemPackagesPath()}); the copy in ${config_1.default.getPackagesPath()} is not loaded`);',
            '            return;',
            '        }',
            '        loadPackage(packageName);',
            '    });',
        ].join('\n')
    );
});
