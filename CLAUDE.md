# CLAUDE.md

Notes for coding agents working **in this repository**. Downstream packages that *include* javascript-build should follow [SKILL.md](SKILL.md), not this file.

javascript-build is a GNU Make build system. The makefiles and shared configs *are* the product — there is no JavaScript package here. This repo's own `Makefile` is a snapshot-test harness; it does not `include Makefile.base`.

## Deliverables

| File | Role |
| --- | --- |
| `Makefile.base` | Build system consumers `include`. Targets: `help`, `test`, `lint`, `doc`, `cover`, `commit`, `publish`, `changelog`, `gh-pages`, `clean`, `superclean` |
| `jsdoc.json` | Shared JSDoc config (no snapshot tests; consumers re-download it) |
| `tools/icons.js` | The icon renderer - an SVG icon (a subset of SVG) into PNG files, with no dependencies. `Makefile.base`'s `build/npm.build` recipe copies it from `JAVASCRIPT_BUILD_DIR` (or downloads it from GitHub Pages) into the consumer's `build/` when there's an `icons` target, and that target uses it |
| `tools/coverage.js` | The `node --test` coverage reporter - lists what isn't covered, by line, and writes the HTML report, with no dependencies. `Makefile.base`'s `build/npm.build` recipe copies (or downloads) it into the consumer's `build/`, and its `cover` target uses it |
| `SKILL.md` | Agent playbook for **downstream** packages |
| `creator/` | The javascript-build Creator - a BareScript MarkdownUp application that creates a new javascript-build project archive from a form. Served from GitHub Pages at `creator/` |
| `README.md` | Human reference for targets and variables |

Consumer stubs wget `Makefile.base` / `jsdoc.json` from GitHub Pages (older stubs also request `eslint.config.js`, which was removed - `make lint` uses simple-esm-lint, which needs no config), or copy them from `../javascript-build` when that tree exists. Downstream agents load `SKILL.md` from `../javascript-build/SKILL.md` if that file exists, otherwise from `https://raw.githubusercontent.com/craigahobbs/javascript-build/main/SKILL.md`. This repo's `make gh-pages` is a no-op; GitHub Pages serves these files from the repo root. Do not assume a make target publishes Pages.

`index.html` is a MarkdownUp shell for the README. Leave it unless the user asks.

## Commands

| Target | Purpose |
| --- | --- |
| `make test` | Run every snapshot fixture, the Creator's and the tools' tests, and the check that the README's minimum Node version is `Makefile.base`'s |
| `make test-<name>` | One fixture (`tests/<name>/`, e.g. `make test-commit`) |
| `make test-creator` | The Creator's unit tests (100% coverage) and static analysis; `TEST='name'` runs one test. Part of `make test` |
| `make test-tools` | The tools' unit tests (`tools/tests/`) with Node's built-in coverage at 100%, and simple-esm-lint (via `npx`); `TEST='name'` runs one test. Part of `make test`. No npm install - the tools have no development dependencies. With `USE_DOCKER` or `USE_PODMAN` in the environment, Node runs in `node:current-slim` |
| `make commit` | `test` only |
| `make clean` | `build/` and `test-actual/` |
| `make changelog` | Rewrite `CHANGELOG.md` via a local simple-git-changelog venv |

Do not run `make changelog` unless asked. There is no `cover` / `lint` / `publish` in *this* Makefile.

## Creator

`creator/` is the javascript-build Creator, modeled on the BareScript Creator (`../bare-script/static/creator/`). Invoke the `bare-script` skill before changing its `.bare` files.

| File | Role |
| --- | --- |
| `creator.bare` | The application - landing page, project type form, archive creation, history. It takes an application model, so it names no project type |
| `creatorUtil.bare` | Shared file generators - form fields and validation, LICENSE, the Makefile's coding agent rule, `SPEC.md` |
| `creatorJavaScript.bare` | The application model and its project types - every generated file that is specific to javascript-build |
| `index.html`, `creator.md` | The MarkdownUp page |
| `test/` | Unit tests - `test/runTests.bare` enforces 100% coverage |

- `creator.bare`, `creatorUtil.bare`, and their tests are the same files as `../python-build/creator/`, differing only in the license header. Make a change to either in both repos.
- The Creator fetches `../SKILL.md` and bundles it in the project archive, so the generated project's agent has the skill before anything is downloaded.
- A generated project's README says only that it is developed using javascript-build - not how it was created.
- The generated Makefile is the README's stub plus a rule that runs a coding agent on `SPEC.md` when the package's first module does not exist. If the stub in the README changes, change `creatorJavaScript.bare` too.
- `make test-creator` builds `build/venv-creator/` with the `bare-script` package (the `bare` CLI) - the Creator's only development dependency.
- To try a generated project, serve the repo root (`python3 -m http.server`), open `creator/`, create a project, and run its `make commit` with `JAVASCRIPT_BUILD_DIR` set to this checkout.

## Tests

Snapshots of `make -n` (dry-run command text), not of execution.

1. Fixture `tests/<name>/Makefile` sets placeholder versions (`NODE_IMAGE := node:X`, `JSDOC_VERSION := ~X.Y`, ...) and `include ../../Makefile.base`.
2. `TEST_RULE` in the top-level Makefile runs `make -C tests/<name>/ -n --no-print-directory …`, rewrites `make[N]` → `make[X]` and the opening backtick → `'` in "Nothing to be done" lines and removes each line's leading whitespace (so output matches GNU Make 3.81 and 4.x), and diffs `test-actual/<name>.txt` against `test-expected/<name>.txt`. `make test` stops at the first diff; use `make -k test` to see every failure.
3. Checked-in empty markers skip install recipes in the dry run:
   - `build/npm.build` — the Node version check, npm install, and the tools' copies, already done
   - `build/venv-changelog.build` — changelog venv already created
4. `-2` fixtures pair with the unmarked fixture. For host tests, unmarked shows install (`tests/commit/`) and `-2` has the marker (`tests/commit-2/`). For `USE_DOCKER` / `USE_PODMAN`, unmarked has the marker and `-2` shows image pull plus install. Fixtures without a `-2` (changelog, clean, help, lint-no-install, superclean, test-use-jsdom) carry no marker, but `cover-args`, which has one.
5. On failure, `test-actual/<name>.txt` is left in place. If the change is intentional, copy it to `test-expected/<name>.txt` in the same commit. Never commit `test-actual/`.
6. To add a test: fixture Makefile (+ markers as needed), `$(eval $(call TEST_RULE, <name>, <goal and vars>))` in the top-level Makefile, and `test-expected/<name>.txt`.
7. The top-level Makefile sets `OS := Unknown` (a guard; `Makefile.base` has no OS-specific code today) and unexports `USE_DOCKER` / `USE_PODMAN` so environment values don't leak into fixtures. Do not remove that. Never pass `USE_DOCKER=` / `USE_PODMAN=` on the `make test` command line — command-line variables reach the sub-make and break every host fixture. This repo's own `make changelog` uses `build/venv/` and `VENV_BIN` (`bin` vs `Scripts`); do not delete that Windows branch as unused.

Fixtures set `NODE_IMAGE := node:X`, and fixtures that run npm install also set the `*_VERSION` pins to `~X.Y`. Changing the default `NODE_IMAGE` or pinned versions in `Makefile.base` does not update snapshots; it still needs a README update when user-facing. `PYTHON_IMAGE` is **not** overridden — changing its default changes the `changelog-use-{docker,podman}` snapshots.

`test-use-jsdom` is the pass-through for `USE_JSDOM`. New variables that appear in recipes should show up in a snapshot that prints them. Currently unsnapshotted: `TEST=` (but `cover`'s), `superclean` under docker/podman, and `GHPAGES_SRC` / `*_ARGS` overrides (but `COVER_ARGS`) — add a fixture if you change those paths. `cover-args` covers a `COVER_ARGS` override with `TEST=`.

## `Makefile.base`

- System Node by default. `USE_DOCKER=1` / `USE_PODMAN=1` sets `NODE_SHELL` (and `PYTHON_SHELL` for changelog) to `docker run` / `podman run`.
- `NODE_VERSION_MIN` is the minimum Node version, which the `build/npm.build` recipe checks first (`NODE_VERSION_CHECK`). Raise it only when the build needs a newer Node, and never beyond Node's Active LTS release - there is no yearly raise. The README states the version and the policy, and `make test` fails if the README's version isn't `Makefile.base`'s. It's `:=`, not a pin that consumers and fixtures override, so raising it changes every snapshot that shows the install. No recipe may assume a Node older than it.
- What the build waits on Node for is `nodeIssues`, at the top of `tools/tests/testCoverage.js` - each workaround for Node's coverage, and each wait for a fix, with a test that reproduces it. The procedure is there: with the first Node release that fixes one, its test fails once and says what to set (`fixedVersion` and `removeDate`, six months later); the test then passes with or without the fix, so the workaround stays for the Nodes without it; from `removeDate` the test fails again, and it's time to remove the workaround and the issue, to make its test assert the fix alone (it stays, as the proof that the raised minimum has the fix), and to raise `NODE_VERSION_MIN`. When either failure comes, do what it says in that commit - don't skip the test, or move a date to quiet it. The failure names the one case for a later date: a fixed version that's newer than Node's Active LTS release. `fixedVersion` is the version in the failure, unless the fix's pull request or Node's changelog shows it in an earlier version of Node's Active LTS release - then it's that one. The failures come only when Node is updated where javascript-build's tests run. Add an issue and its test with any new workaround for Node, and don't keep one anywhere else. An issue that isn't reported to Node is never fixed until it is - its comment says so.
- `build/npm.build` is the npm install marker - the environment. Everything the build downloads, its recipe downloads: the npm packages, `build/coverage.js`, and `build/icons.js` if `ICONS_RENDERS` isn't empty. Recipes that need any of them depend on it, so no target needs the network after it. The tools are gotten before the `touch`, so a failed download is retried. A variable that adds to the environment (`USE_JSDOM`, `USE_ICONS`) takes effect when it's created - set later, it needs a `make clean`, as python-build's `UNITTEST_PARALLEL` does. Do not get a tool in its own target's recipe.
- `cover` uses Node's experimental coverage options, so a Node release may change them. `tools/tests/testCoverage.js` runs `node --test` with the same options - keep the two the same - so it fails here first. `--test-coverage-exclude='node_modules/**'` replaces Node's default exclude, the test files. The reporters' destinations match them in order: `coverage.js`, then `NODE_TEST_ARGS`'s.
- `commit` is `test` + `lint` + `doc` + `cover`. `publish` and `gh-pages` depend on `commit` so parallel `make -j publish` cannot upload before tests finish. Do not drop that.
- Each public target is `x: _x` with the recipe on `_x`, so consumers can extend `x`. Keep that for new targets, and add them to the `_help` usage string (snapshotted in `help.txt`).
- `GHPAGES_SRC` is read at include time (`ifneq`); empty disables the `gh-pages` target. `NODE_SHELL` / `PYTHON_SHELL` are `:=`, so `NODE_IMAGE` / `PYTHON_IMAGE` reach `docker run` only if set before the `include`. Fixtures always set variables before `include`, so snapshots won't catch expansion-timing changes.
- `USE_JSDOM` appends jsdom to the npm install line.
- `ICONS_RENDERS` (default `ICONS_RENDERS_DEFAULT` if `USE_ICONS` is set) is read at include time (`ifneq`); empty disables the `icons` target. A render's background `icon` is the icon's background color (the fill of its first shape, a rect that fills the view box). The target depends on `build/npm.build`, whose recipe gets `build/icons.js`. The `icons` fixture covers `USE_ICONS`, and `icons-2` the overrides (`ICONS_RENDERS` extending the defaults, and `JAVASCRIPT_BUILD_DIR`) with `USE_DOCKER`; neither has a marker, so both show the install.
- Pinned versions (`SIMPLE_ESM_LINT_VERSION`, `JSDOC_VERSION`, …) sit near the top of `Makefile.base`. Test fixtures override them, so bumps do not change snapshots.
- Recipe bodies: `$(NODE_SHELL)` is empty on the host and a container prefix otherwise. Keep commands written as `$(NODE_SHELL) node …` / `$(NODE_SHELL) npx …`.
- `JAVASCRIPT_BUILD_TOOL` is a plain assignment, not a `define`, so its continuation lines are joined when it is read, and its snapshots match in GNU Make 3.81 and 4.x.
- Indent a recipe's continuation lines (after a trailing `\`) with two tabs, as the `_cover` recipe's are - one past the recipe's tab. GNU Make 4.x drops a tab there when it prints the recipe and 3.81 keeps it, so the snapshot tests remove each line's leading whitespace.

GNU Make (`makefile-gmake`). Keep the MIT license header.

## Docs

| Change | Also update |
| --- | --- |
| User-facing target, variable, or stub Makefile | `README.md` and the matching snapshot(s) |
| Downstream agent workflow (`make test`, `TEST=`, coverage gate, `USE_JSDOM`, …) | `SKILL.md` |
| Snapshot command text | `test-expected/<name>.txt` (same commit) |
| Responsible Maintenance rules, the optimization and simplification loops, or the pre-publish work | `SKILL.md`, and the same change in `../python-build/SKILL.md` - the two skills share that text, differing only in language specifics. The README's "Responsible Maintenance" section states what the build enforces |

Do not copy the README variable catalog into `SKILL.md` or this file.

## Do not

- Apply [SKILL.md](SKILL.md) here (`make cover`, jest bans, `lib/` / `test/` layout). That skill is for consumers.
- Add a JavaScript package, jest, or a second test runner for the makefiles (the Creator's BareScript tests are its own).
- Rewrite consumer WGET stubs in the README unless the download contract changes.
- Hand-edit `CHANGELOG.md`; use `make changelog` when asked.
- Add anything that changes what a version specifier installs, such as a minimum release age - the specifiers (the `*_VERSION` pins, and the consumer's own) alone decide, so a release series takes each new patch release as it comes out.
