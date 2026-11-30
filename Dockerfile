FROM docker.io/thelounge/thelounge:4.5.2@sha256:4a714b5bca62b19ab79468efb8cdd1b260fa7e82eb96de03d85a422fd2873522

USER root

# Alpine's security fixes published since the upstream image was built.
RUN apk upgrade --no-cache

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
