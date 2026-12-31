# The machine every containerized CI job runs on: the Playwright image those
# jobs observe in, with the tools they need installed once, here.
#
# Each job used to install them itself, from the Ubuntu mirror, before its
# checkout. Most runs took seconds; a few took over half an hour, when
# `azure.archive.ubuntu.com` served the compiler at 40 kB/s, and a pull
# request's slowest check was set by the mirror rather than by its tests. Built
# here, the mirror is read once per change to this file.
#
# The Playwright image already carries git, which `actions/checkout` needs to
# make a repository rather than unpack an archive. What each tool added here is
# for:
#
# - git-lfs, for the store's test that commits a baseline through the filter,
#   which skips where git-lfs is absent, and for the `lfs` job's pull. Ubuntu's
#   package turns its filter on for every repository, so every checkout would
#   fetch the baselines and `doctor` would find no pointers to name; it is
#   turned off again, and a job that wants the files installs it in its own
#   checkout.
# - build-essential and curl, for the native scanner, built on this machine by
#   `.github/actions/build`, which installs Rust through rustup.
# - strace, for `variance job`, which records what the site's job read and wrote
#   from under the job, whatever language each of its commands is written in.
# - openjdk-21-jre-headless, for TLC, which `.github/actions/tla-test-plans`
#   runs. Installing Java in the job made the merge queue depend on a download
#   service being up.
# - python3 and pytest, for the pytest recorder's integration test, which skips
#   without CPython 3.12 and pytest. pytest comes from PyPI at a pinned version,
#   since Ubuntu's package is two major versions behind it.
#
# The image is published by `.github/workflows/ci-image.yml` under this file's
# git blob id, so a workflow names the image by the content it was built from,
# and `tools/boundaries.check.ts` refuses a workflow naming any other tag.
FROM mcr.microsoft.com/playwright:v1.64.1-noble

RUN apt-get update \
  && apt-get install -y --no-install-recommends git-lfs build-essential curl ca-certificates strace openjdk-21-jre-headless python3 python3-pip \
  && python3 -m pip install --no-cache-dir --break-system-packages pytest==9.2.0 \
  && rm -rf /var/lib/apt/lists/* \
  && git lfs uninstall --system \
  && ! git config --system --get-regexp '^filter\.lfs\.'
