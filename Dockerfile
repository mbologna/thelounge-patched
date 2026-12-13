FROM docker.io/thelounge/thelounge:4.5.2@sha256:60d42e314a1d13e37af23f7356e9d1a1aa49aa08a2288161d43fc2dc950b20b2

USER root

# Alpine's security fixes published since the upstream image was built.
RUN apk upgrade --no-cache

# Security fixes in The Lounge's dependencies that v4.5.2 doesn't ship yet.
# Upstream pins the vulnerable versions; linkify-it 5, node-forge 1.4 and lodash
# 4.18 are already on its main branch (4.6.0-pre) with no code changes. Each
# package is installed on its own and replaces the copy in yarn's global
# node_modules; whatever it depends on stays nested under it, so no other
# package sees a new version. verify-deps.js checks the versions and drives
# each one the way The Lounge does. Renovate bumps them (patches and minors;
# renovate.json's customManagers). Drop an entry once a The Lounge release
# ships that version or newer. engine.io 6.6.12 (CVE-2026-137200) went in on
# 2026-12-02, at 13 days a day short of the usual 14-day minimum age, so its
# fix and 2.0.2's ship in one TheLounge restart instead of two.
RUN set -eu; \
    G=/usr/local/share/.config/yarn/global/node_modules; \
    for spec in @fastify/busboy@3.2.5 body-parser@1.20.9 engine.io@6.6.12 linkify-it@5.0.2 \
                lodash@4.18.1 node-forge@1.4.3 path-to-regexp@0.1.13 ws@8.23.0; do \
        name=${spec%@*}; dir=/root/deps/${name#@}; \
        npm install --prefix "$dir" --omit=dev --no-package-lock --no-audit --no-fund \
            --ignore-scripts --loglevel=error "$spec"; \
        rm -rf "$G/$name"; mv "$dir/node_modules/$name" "$G/$name"; \
        rm -rf "$dir/node_modules/.bin" "$dir/node_modules/.package-lock.json"; \
        find "$dir/node_modules" -mindepth 1 -maxdepth 1 -type d -empty -delete; \
        if [ -n "$(ls -A "$dir/node_modules")" ]; then \
            mkdir -p "$G/$name/node_modules" && mv "$dir/node_modules"/* "$G/$name/node_modules/"; \
        fi; \
    done; \
    # engine.io pins ws ~8.21.0, a line with no fixed release (CVE-2026-140009 is
    # fixed in 8.23.0), so its nested copy is replaced too; ws keeps its API across
    # 8.x and verify-deps.js runs the socket.io handshake over it. Drop this once an
    # engine.io release allows ws 8.23.
    npm install --prefix /root/deps/engine.io-ws --omit=dev --no-package-lock --no-audit \
        --no-fund --ignore-scripts --loglevel=error ws@8.23.0; \
    rm -rf "$G/engine.io/node_modules/ws"; \
    mv /root/deps/engine.io-ws/node_modules/ws "$G/engine.io/node_modules/ws"; \
    rm -rf /root/deps /root/.npm

# The plugin and theme, built in. The volume on /var/opt/thelounge hides
# anything under it, so they go to /usr/local/lib/thelounge/packages, which
# thelounge-system-packages.js makes The Lounge load as well (the copy here wins
# over one of the same name in the volume). `thelounge install` fills it the way
# it fills the volume, with its own yarn and --ignore-scripts, against a scratch
# home, and fails the build if a release doesn't support this The Lounge
# (thelounge.supports) or this Node (engines.node). verify-system-packages.js
# then loads them. Renovate bumps the pins.
# renovate: datasource=npm depName=thelounge-plugin-apprise-push
ARG THELOUNGE_PLUGIN_APPRISE_PUSH_VERSION=2.0.1
# renovate: datasource=npm depName=thelounge-theme-chat
ARG THELOUNGE_THEME_CHAT_VERSION=1.6.1
RUN set -eu; \
    home=/root/thelounge-build; \
    mkdir -p "$home"; \
    printf 'module.exports = { prefetch: false };\n' >"$home/config.js"; \
    for spec in "thelounge-plugin-apprise-push@$THELOUNGE_PLUGIN_APPRISE_PUSH_VERSION" \
                "thelounge-theme-chat@$THELOUNGE_THEME_CHAT_VERSION"; do \
        THELOUNGE_HOME="$home" thelounge install "$spec"; \
    done; \
    rm -rf "$home/packages/package_manager_cache"; \
    install -d -m 0755 /usr/local/lib/thelounge; \
    mv "$home/packages" /usr/local/lib/thelounge/packages; \
    rm -rf "$home"

# One script per upstream PR (open, or still to be drafted): see patches/ and
# the table in README.md. Every patch script runs first, and each fails the
# build if the code it edits changed upstream; then every verify-*.js checks
# that the patched code does what it should. The scripts are bind-mounted, so
# they never become a layer of the image.
RUN --mount=type=bind,source=patches,target=/tmp/patches \
    for script in /tmp/patches/*.js; do \
        case "${script##*/}" in lib.js|verify-*) ;; *) node "$script" || exit 1 ;; esac; \
    done \
    && for script in /tmp/patches/verify-*.js; do node "$script" || exit 1; done

# The node base image also ships npm, npx, corepack and a global yarn. The
# Lounge needs none of them: `thelounge install` runs the yarn that is one of
# its own dependencies, under node. Removing them keeps their bundled
# dependencies, and those dependencies' CVEs, out of the image. The upstream
# image has no /tmp; earlier builds of this one did (root-owned, 0755), so
# it stays.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
        /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
        /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-v* \
    && install -d -m 0755 /tmp

USER node
