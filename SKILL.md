---
name: javascript-build
description: >
  Develop a downstream javascript-build package (Makefile includes Makefile.base).
  Use when running make test, lint, cover, or commit; adding tests; changing that
  Makefile; adding or upgrading a dependency; asked for a profile-guided
  optimization loop, a simplification loop, or the pre-publish work (preparing a
  release); and after any meaningful code change. Do not use when editing the
  javascript-build repository itself.
---

# javascript-build (downstream)

This skill is the build workflow for **packages that include** javascript-build. Package-specific behavior stays in the consumer `CLAUDE.md`. Human reference for every target and variable is javascript-build's [README](https://github.com/craigahobbs/javascript-build#readme) - `README.md` beside this skill in a javascript-build checkout. Do not use this skill when changing `Makefile.base` itself — that is javascript-build's `CLAUDE.md`.

A package's `CLAUDE.md` says where to load this file from - `.claude/skills/javascript-build/SKILL.md` in a package made by the javascript-build Creator, which bundles it; otherwise `../javascript-build/SKILL.md` if that file exists, or [https://raw.githubusercontent.com/craigahobbs/javascript-build/main/SKILL.md](https://raw.githubusercontent.com/craigahobbs/javascript-build/main/SKILL.md). If none is available, `make help` and the consumer `Makefile` are enough for day-to-day work; do not invent a second toolchain.

## Responsible Maintenance

A javascript-build package follows [Responsible Maintenance](https://craigahobbs.github.io/responsible-maintenance/) by default: 100% unit test coverage, minimal total dependencies, pedantic static analysis, and no unused code. The build enforces what it can; the rest is yours. When the Responsible Maintenance skill ([SKILL.md](https://craigahobbs.github.io/responsible-maintenance/SKILL.md)) is available, follow it too - this section is how its rules are carried out here.

- **100% coverage** - lines, branches, and functions of all of the project's JavaScript, whatever folder it's in. Every change ships with the tests that cover it, and those tests assert on results. `make cover` checks only `lib/` and `test/` by default, so when code is in any other folder (`tools/`, `bin/`, `static/`), add that folder to `COVER_ARGS` in the Makefile, in the same change that adds the code: `COVER_ARGS := $(COVER_ARGS) --test-coverage-include='tools/**'`, after the include. Exclude only generated or copied-in files, with a comment that says why.
- **Total dependencies** - a dependency is everything it installs, not the one name in `package.json`; a sub-dependency carries most of the same risks as a direct one. Keep `dependencies` empty or close to it, and `devDependencies` to what the build installs. Before proposing a dependency, run `npm install --dry-run <package>` and give the user the number of packages it would add. Never add one silently.
- **Portable builds** - the build runs on Linux, macOS, and Windows (MSYS2), the platforms [setup](https://craigahobbs.github.io/setup/) prepares. A Makefile recipe may use Make, a POSIX shell and its core utilities, git, Node, and what `make` installs - never a web browser (headless Chrome, for example), an image or document converter, a Homebrew or apt package, or a command or option that only one operating system has (`open`, `pbcopy`, BSD `sed -i ''`). A program the build doesn't install is a dependency that nothing pins or installs, and build machines often lack it. Do that work in a Node script in the package, tested like the rest - javascript-build's own `make icons` renders PNG files with `tools/icons.js`, not a browser. If a step can't be made portable, tell the user.
- **Latest versions** - the latest version is the supported one. `make` installs the build's own tools at pinned, current release series - don't override a `*_VERSION` variable to hold one back. For the package's own dependencies, `npm outdated` lists what is behind: move the range in `package.json` to the latest stable release series in the style the package already uses (usually `~X.Y`), then `make clean` and `make commit`. Don't raise a range to a specific patch version unless the package needs that patch. The version specifiers alone decide what is installed - the build adds nothing that changes it, such as a minimum release age: a release series takes each new patch release as it comes out, and a new release series comes only by moving the specifier. Stable means a final release that has had time to settle: how long a new release series takes differs from one dependency to the next, so judge each by its own record - how its recent release series fared, and whether their first releases needed quick fixes - not by a fixed number of days. If a new release series is too new to take, keep the previous one for now and tell the user which dependency waits, and why.
- **Pedantic static analysis** - of all of the project's JavaScript, whatever folder it's in. `make lint` must report nothing. It checks only `lib/` and `test/` by default, so when code is in any other folder, add that folder to `LINT_ARGS` in the Makefile, in the same change that adds the code (and to `COVER_ARGS`, as above): `LINT_ARGS := $(LINT_ARGS) tools/`, after the include. Fix the code; disable a rule only for a genuine false positive, on the one line, with the reason. A folder that isn't linted or covered is a gap to fix, even if the package's `CLAUDE.md` or README says that it isn't.
- **No unused code** - delete it, and its tests. 100% coverage does not prove there is none: it cannot see a dead `||` operand or an export nothing imports.
- **Badge** - a package that meets all of this may carry the badge at the top of its README, with its other badges. Offer it; don't add it to a package that falls short.

  ```markdown
  [![Responsible Maintenance](https://craigahobbs.github.io/responsible-maintenance/badge.svg)](https://craigahobbs.github.io/responsible-maintenance/)
  ```

## Identify

The consumer `Makefile` downloads `Makefile.base` and `jsdoc.json` on first run (older stubs also try to download `eslint.config.js`, which no longer exists - remove that line, its `clean` entry, and its `.gitignore` entry), copies from `../javascript-build` when that tree exists, and `include`s the downloaded makefile. Those downloads are gitignored; `make clean` deletes them. Do not commit or hand-edit them. Do not rewrite the WGET stub.

Layout: sources in `lib/`, tests in `test/`, metadata in `package.json`.

**New packages** are created with [the javascript-build Creator](https://craigahobbs.github.io/javascript-build/creator/), which generates the Makefile, `package.json`, README, license, `CLAUDE.md`, a `SPEC.md` to implement, and a copy of this skill at `.claude/skills/javascript-build/SKILL.md`. Don't hand-assemble a new package when the user can create one there. A created project's Makefile runs a coding agent on `SPEC.md` when the package's module does not exist, and refuses to from inside an agent session - create that file before running `make`. A package's README says that it is developed using javascript-build; it does not say how the package was created.

## Commands

Run from the consumer repo root. `make` installs simple-esm-lint, jsdoc (and jsdom if `USE_JSDOM` is set) via `npm install --save-dev`, gets javascript-build's own tools (the coverage reporter, and the icon renderer if `USE_ICONS` or `ICONS_RENDERS` is set), and records `build/npm.build` - everything the build downloads, it downloads then. After setting `USE_JSDOM` or `USE_ICONS`, run `make clean` so the next `make` installs it. The install fails if Node is older than javascript-build's minimum, which the error names: use a current Node, or `USE_DOCKER=1` / `USE_PODMAN=1` - don't work around the check. Extra packages belong in `package.json`, not a one-off `npm install`.

| Target | Purpose |
| --- | --- |
| `make test` | `node --test` on `test/` |
| `make lint` | simple-esm-lint on `lib/` and `test/` (no config file; disable a rule with `--disable RULE` in `LINT_ARGS` or a `// simple-esm-lint-disable-next-line RULE` comment) |
| `make cover` | Node's built-in coverage; **fails under 100%** unless the Makefile overrides `COVER_ARGS`. The end of its output lists each miss - `lib/file.js:12: function not covered: <source>` |
| `make commit` | `test` + `lint` + `doc` + `cover` — the quality gate |
| `make clean` | `build/`, `node_modules/`, `package-lock.json` (consumer stubs also remove the downloads) |
| `make superclean` | `clean` plus pulled container images |
| `make icons` | Render the SVG icon into its PNG files with javascript-build's dependency-free renderer - after changing the icon; commit the PNGs. The target exists when `USE_ICONS` (the default PNG files) or `ICONS_RENDERS` is set before the include |

One test (also works with `make cover`):

```
make test TEST='My Test'
```

`TEST=` is passed to `node --test --test-name-pattern`. It is a name pattern, not a file path.

`make -n <target>` prints the commands without running them. `make -j commit` is supported.

Default `make` uses the system Node. Containers: `make commit USE_DOCKER=1` or `USE_PODMAN=1` (`NODE_IMAGE`).

HTML coverage: `build/coverage/index.html`.

Extended recipes that need `node_modules` should depend on `build/npm.build` and prefix commands with `$(NODE_SHELL)` so they work under Docker/podman.

### Only when asked

- `make changelog` — prepends the commits since the last release to `CHANGELOG.md`
- `make gh-pages` — rsync `GHPAGES_SRC` to `../<repo>.gh-pages` (depends on `commit`; does not commit or push the site)
- `make publish` — npm (depends on `commit`). **The user runs this.** Don't run it, and don't offer to.

Version for packages is `version` in `package.json`. Bump it only as part of a release - see [Pre-publish work](#pre-publish-work).

## Local overrides

After this skill, read the consumer `Makefile` and `CLAUDE.md`. Common knobs (full catalog in the README):

- `USE_JSDOM` — add jsdom as a development dependency
- `LINT_ARGS` — simple-esm-lint arguments (default `lib/ test/`; often appended after include; `ESLINT_ARGS` is the deprecated name)
- `COVER_ARGS` — coverage flags: `--test-coverage-include` globs (default `lib/**` and `test/**`), `--test-coverage-exclude` globs, and the 100% thresholds
- `GHPAGES_SRC` — must be set **before** `include Makefile.base`
- `NODE_IMAGE` — container image for `USE_DOCKER` / `USE_PODMAN`

Do not lower the coverage gate, skip `cover`, or leave untested branches. `/* node:coverage ignore next N */` only for version/platform-dependent code the consumer already uses that way. It goes on its own line before the code, and N must reach the last line of the branch or function (its closing brace) - Node still counts one that is partly ignored.

Never import a module with a query or fragment (`file.js?1`) - `make cover` fails if a covered module is. When a test needs a fresh module, reset the module's state, or give the test its own test file (each runs in its own process).

## After a meaningful change: optimize, then simplify

After a meaningful code change - a new feature, a rewrite, a substantial fix - and once `make commit` passes, run the [profile-guided optimization loop](#profile-guided-optimization-loop), then the [simplification loop](#simplification-loop). Then alternate them - optimize, simplify, optimize, simplify - until a full round of each finds nothing worth keeping. Optimization goes first because it adds code and special cases; simplification then tidies what is left without undoing the wins.

- Never mix them. An optimization changes how the code runs and must leave its output identical. A simplification changes how the code reads and must leave its output *and* its timing alone. A behavior change belongs to neither - raise it with the user.
- Each loop's result is its own commit, separate from the feature and from the other loop. Commit only when asked; otherwise leave each result in the working tree and say what is ready.
- Skip both for a trivial change (docs, configuration, a rename, a one-line fix). Skip the optimization loop when the code has no workload worth measuring. Say when you start the loops and when you skip them.
- Don't stop mid-loop to report status. Finish the loop, run the gate, then report once.

Rules for both loops:

- **Scratch files stay out of the commit.** Keep the harness, baseline snapshot, and profiles in `build/pgo/` (gitignored; `make clean` deletes it) and remove anything you put elsewhere before the gate.
- **The gate is `make commit`,** run alone - never while a timing is running, or both are garbage. Read its exit status directly: `make commit | tail` reports `tail`'s status and has hidden a coverage failure before. Run it after every kept change, not only at the end.
- **Time A/B, interleaved.** Machine load drifts a few percent within minutes - enough to fake or hide a win. Alternate baseline and candidate, each in a fresh process, for 3-7 rounds, and compare the **minimum** of each (the median is bimodal on a busy machine). Under about 2% is noise; 3 rounds resolve about ±4%, so a small claimed win needs more rounds. A workload you didn't change, timed in the same runs, is the noise control - if it moves as much as the one you changed, you have measured nothing.
- **Compare output by digest.** The harness prints a hash of everything the workload produced beside its time. An identical digest is the only proof that behavior held.

## Profile-guided optimization loop

Make the code faster without changing what it does. Every kept change is measured, and the output never moves.

1. **Harness** (`build/pgo/bench.mjs`). It takes the library directory as an argument and imports from it, so one script runs both the baseline and the working tree. It runs a realistic workload - real inputs at real sizes, not a synthetic blob - in-process: one warm-up pass, then N timed passes with `performance.now()`. It prints the minimum time and a digest of everything the workload produced (`createHash('sha1')` from `node:crypto`). Don't let the workload read the working tree's own `lib/` as input - editing it would change the digest.
2. **Baseline snapshot.** `mkdir -p build/pgo/base && git archive HEAD lib package.json | tar -x -C build/pgo/base`. A copy, not `git stash` - both must exist at once to interleave. In a tree with no commit yet - a new package, or one that isn't a git repository - copy the files instead: `cp -R lib package.json build/pgo/base/`. Record the baseline's digest and time.
3. **Profile.** `rm -rf build/pgo/prof && node --cpu-prof --cpu-prof-dir=build/pgo/prof build/pgo/bench.mjs lib`. Summarize the `.cpuprofile` JSON with a short script: self time per function is the sum of `timeDeltas[i]` credited to node `samples[i]` (don't use `hitCount`), keyed by `callFrame.functionName`, `url`, and `lineNumber`; `positionTicks` gives per-line detail. Look at self time by function, totals by file, and - for a hot function - its callers.
4. **Where the profile is flat, count instead.** The largest wins have come from call counters (how often is this computed - and how often for the same input?), ablation (time the workload with one feature off), a tiny-input run (fixed cost per call or per file), and a micro-benchmark of two forms before touching the code.
5. **One candidate, alone.** Take it from the top of the profile, not from reading the code.
6. **Digest first, then tests.** The digest must equal the baseline's. Then `make test`.
7. **A/B** as above: `node build/pgo/bench.mjs build/pgo/base/lib` against `node build/pgo/bench.mjs lib`.
8. **Keep or revert, now.** Keep a repeatable win above the noise. Revert a neutral or negative result immediately - and a small win that costs real code, a public API change, or readability. Write down what you rejected and what it measured.
9. **After a keep:** `make commit` (a fast path is a new branch and needs its own test - or find a branch-free form), re-profile, and continue. Leaving the gate to the end means discovering every uncovered branch and lint error at once.
10. **Stop when the profile is flat** - no hotspot you own above a few percent, or a full round with nothing kept. Then run `make commit` and one last A/B of the working tree against the original baseline.

What usually pays, in order: do the work fewer times (a cache for work that is repeated, an early exit, an accidental quadratic); hoist loop-invariant work out of the loop; do less per element in the innermost loop. What usually doesn't: memoization in a `WeakMap` (the collector takes it back), hand-unrolling what V8 already optimizes, and engine flags.

Also:

- An in-process win shrinks end to end - for a CLI, startup dominates. Report the end-to-end number too.
- If the code must also be fast without a JIT (`node --jitless`), profile and A/B under both. A form that wins in one can lose in the other.
- A new enumerable property on an object the package returns changes what `JSON.stringify` and callers see. That is a behavior change.
- A real-world workload sometimes exposes a real bug. Fix it separately, with a regression test.

**Report:** time before and after for each workload; each kept change with its measured effect; each rejected candidate with its measurement; why the loop stopped and what the profile says is left; the gate's result.

## Simplification loop

The aim is less code, more consistency, and clearer expression - nothing else. Behavior and timing stay where they are.

1. **Baseline.** Start from a clean tree that passes `make commit`, with the optimization loop's result already committed or saved as its own patch. Record the output digest, the timing, and the line count (`wc -l lib/*.js`).
2. **Review whole files, not the diff.** Read every file in scope, start to finish. Two scans find what reading misses: a repeated-window scan (normalize whitespace, hash every four-line window, report the windows that occur more than once) and an unused-declaration scan (count the references to every exported name, object property, and parameter - `grep -rn` across `lib/` and `test/`).
3. **Candidates:** dead or unreachable code; unused parameters, fields, variables, and exports; duplicated logic that an *existing* helper already covers; a special case the general path already handles; a guard that restates what its caller or callee guarantees; a construct with a clearly simpler equivalent; a name or control-flow shape that doesn't match its neighbors.
4. **Not candidates:** anything that undoes a deliberate optimization (read the optimization commits first - `git show <commit>`, or the optimization loop's notes if its result isn't committed - and treat that code as off limits unless a timing says otherwise); a new abstraction or file that adds more than it removes; "saves two lines but reads worse"; a rename, reformat, or comment reword for its own sake; any change to a public export, signature, error message, or behavior.
5. **Apply in small batches and gate each one** - `make commit`, and the output digest against the baseline's. A simplification that changes the output is a behavior change in disguise.
6. **Time anything on a hot path, alone, A/B.** A simplification that costs time is an optimization question - leave that code as it was.
7. **Coverage is 100%, so a removed branch takes its test with it,** and unreachable code is deleted, not excluded. Coverage cannot flag a dead `||` or `??` operand, so read for those.
8. **Repeat** until a round's yield is small. Then run `make commit` and a final A/B against the baseline: same digest, timing inside the noise.

If you split the review among parallel reviewers: give each its own scratch copy (shared scratch directories get clobbered), partition by file, name the optimizations that are off limits, and have each return candidates as line range, replacement, why it is equivalent, and lines saved. Apply one reviewer's batch at a time and read every diff against the *current* file - a patch made against the pre-batch file silently reverts the batch before it.

A bug found along the way is not a simplification. Fix it separately, with a regression test that fails without the fix, and report it separately.

**Report:** lines before and after per file; what was removed, merged, or made simpler; what was rejected and why; whether another round is worthwhile.

## Pre-publish work

"Do the pre-publish work" (also "prepare the release", "prepare for publish") means all of the steps below, in order, ending with the package **ready** to publish. **Never run `make publish`, and don't offer to** - publishing is the user's step. Don't stop early: a version bump left uncommitted, or a site left unpushed, is not ready.

1. **Preflight.** `git fetch` and `git status -sb` - a clean tree, on the release branch, level with its remote. Read the last release commit (`git log`, `git show --stat <commit>`) and the top of `CHANGELOG.md` and follow the pattern you find there. If no version was named, bump the patch version and say so. If nothing releasable has changed since the last release, say so instead of releasing.
   List the JavaScript files outside `lib/` and `test/` (`git ls-files '*.js' '*.mjs' '*.cjs'`), and confirm that `LINT_ARGS` and `COVER_ARGS` each include every one, or that it's generated or copied-in and excluded with a comment that says why. If one is missing, stop and report it - its lint fixes and its tests are their own change, before the release.
2. **Dependencies at their latest versions,** as their own commit ahead of the release commit. Run `npm outdated`; move each range in `package.json` that is behind to the latest stable release series (the package's existing style, usually `~X.Y`); for a dependency that was itself just published, confirm the registry serves it first (`npm view <package> version`). Then `make clean` and `make commit`, so the gate runs against what users will install. Commit with a subject such as `<dependency> X.Y`.
3. **Everything else committed first,** one commit per change - the changelog is generated from commit subjects, so each subject should read as a changelog line.
4. **Bump the version** - `"version"` in `package.json`. Grep for the old version elsewhere (README, docs, other manifests) and update what you find.
5. **`make changelog`.** It prepends a `## YYYY-MM-DD` section listing every commit since the last release. Work with the tool - never hand-write a section. If a section is wrong, delete it and run `make changelog` again.
6. **Changelog cleanup** - these edits and no others:
   - rename the new heading to `## X.Y.Z (YYYY-MM-DD)`;
   - delete the previous release commit's own entry (`<package> <previous version>`);
   - delete housekeeping entries that mean nothing to a user of the package (build-system updates, changelog-only commits);
   - keep the tool's format exactly - one blank line between entries, its escaping, its links. Don't reword entries, merge them, or drop a real change.
7. **Release commit** - `CHANGELOG.md` and the version file(s) only, with the subject `<package-name> X.Y.Z`. Then `git push`.
8. **`make clean`, then `make gh-pages`** (when the package publishes a site). The clean matters: a stale `build/` ships pages for things that no longer exist. `make gh-pages` runs `make commit`, then syncs the site into `../<repo>.gh-pages`. It does not commit.
9. **Deploy the site.** In `../<repo>.gh-pages`: review `git status` and the diff (delete strays such as `__pycache__/` or coverage output), then commit everything with the subject `<package-name> X.Y.Z` and `git push`. If the build is identical to what is already deployed, make no commit and say so. If the README or other published links point at the site, the site must be live before the package is published.
10. **`git pull`** in the package repository, so its `gh-pages` branch ref is current. Confirm both trees are clean and nothing is unpushed.
11. **Report "ready to publish"** with the version and the two commit ids, and stop. The user runs `make publish`.

For a **first release or a 1.0**, also: `npm pack --dry-run` and read the file list and size; check `package.json` against a sibling package for missing fields (`description`, `keywords` that matter, `license`, `repository`, `homepage`, `files`, `exports`, `engines`; no `"private"`); install the packed tarball in a scratch directory and import the package by name; confirm the name is free (`npm view <name>`); and read the README as a stranger would - it is the package's npm page.

## Do not

- Add jest, mocha, vitest, ava, prettier, or another task runner
- Switch the Makefile from npm to yarn or pnpm
- Add TypeScript, CI configs, or Makefile-stub rewrites unless asked
- Treat downloaded `Makefile.base` / `jsdoc.json` as project source
- Add a dependency without the user's agreement, or hold one at an old version
- Make a recipe run a program the build doesn't install, or work on only one operating system
- Run `make publish`
- Commit benchmark, profile, or baseline scratch files
