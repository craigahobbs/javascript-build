# javascript-build

[![Responsible Maintenance](https://craigahobbs.github.io/responsible-maintenance/badge.svg)](https://craigahobbs.github.io/responsible-maintenance/)

**javascript-build** is a lightweight GNU Make-based build system for best-practice JavaScript
package development.

- Uses the system Node or the official Node container image
- Run unit tests with [node --test](https://nodejs.org/api/test.html)
- Code coverage using Node's
  [built-in coverage](https://nodejs.org/api/test.html#collecting-code-coverage)
  - 100% code coverage enforced (configurable)
- Static code analysis using [simple-esm-lint](https://github.com/craigahobbs/simple-esm-lint#readme)
- Package documentation using [jsdoc](https://www.npmjs.com/package/jsdoc)
- Publish the package to [npm](https://www.npmjs.com/)
- Publish application or documentation to [GitHub Pages](https://pages.github.com/)

javascript-build packages are
[Responsibly Maintained](https://craigahobbs.github.io/responsible-maintenance/) by default:
`make commit` fails below 100% coverage and on any lint warning, the test runner is Node's own, and
the build's few development dependencies are kept at their latest versions. See
[Responsible Maintenance](#responsible-maintenance).

javascript-build requires Node.js 26.7 or later, and the build says so if Node is older - install a
current Node, or use a Node container image ([USE_DOCKER or USE_PODMAN](#make-options)). The minimum
is raised only when the build needs a newer Node, and never beyond Node's Active LTS release, so a
reasonably current Node is enough.


## Contents

- [The javascript-build Creator](#the-javascript-build-creator)
- [Project Setup](#project-setup)
- [Responsible Maintenance](#responsible-maintenance)
- [Coding Agents](#coding-agents)
- [Make Targets](#make-targets)
- [Make Options](#make-options)
- [Make Variables](#make-variables)
- [Extending javascript-build](#extending-javascript-build)
- [Make Tips and Tricks](#make-tips-and-tricks)


## The javascript-build Creator

[The javascript-build Creator](https://craigahobbs.github.io/javascript-build/creator/) creates a
new javascript-build JavaScript package project from your specification. Fill in its form - the
author, the package name, a description, and a specification of what the package does - and download
the project archive: the Makefile, `package.json`, README, license, and `SPEC.md`. The project's
first `make commit` has [Claude Code](https://claude.com/product/claude-code#featureTerminal) write
the package and its unit tests from the specification, and then runs the tests, lint, documentation,
and coverage.

The project is [Responsibly Maintained](#responsible-maintenance) from its first commit, and it
bundles the javascript-build [skill](#coding-agents) for the coding agents that work on it.


## Project Setup

The basic structure of a javascript-build project is as follows:

~~~
.
|-- .gitignore
|-- Makefile
|-- README.md
|-- lib
|   `-- packageName.js
`-- test
    `-- testPackageName.js
~~~

The basic javascript-build "Makefile" is as follows:

~~~ make
# Download javascript-build
JAVASCRIPT_BUILD_DIR ?= ../javascript-build
define WGET
ifeq '$$(wildcard $(notdir $(1)))' ''
$$(info Downloading $(notdir $(1)))
$$(shell [ -f $(JAVASCRIPT_BUILD_DIR)/$(notdir $(1)) ] && cp $(JAVASCRIPT_BUILD_DIR)/$(notdir $(1)) . || $(call WGET_CMD, $(1)))
endif
endef
WGET_CMD = if command -v wget >/dev/null 2>&1; then wget -q -c $(1); else curl -f -Os $(1); fi
$(eval $(call WGET, https://craigahobbs.github.io/javascript-build/Makefile.base))
$(eval $(call WGET, https://craigahobbs.github.io/javascript-build/jsdoc.json))

# Include javascript-build
include Makefile.base

clean:
	rm -rf Makefile.base jsdoc.json
~~~

Note that the makefile automatically downloads "Makefile.base" and "jsdoc.json" from
javascript-build. It continually updates its development dependencies to the
latest stable versions.

Here is a typical javascript-build project ".gitignore" file:

~~~
/build/
/node_modules/
/Makefile.base
/jsdoc.json
/package-lock.json
~~~

Notice that "Makefile.base" and "jsdoc.json" are ignored because they are downloaded by the
Makefile.

Older makefiles also download "eslint.config.js". javascript-build no longer provides it, so remove
it from the makefile, the "clean" rule, and ".gitignore".


## Responsible Maintenance

[Responsible Maintenance](https://craigahobbs.github.io/responsible-maintenance/) is four project
aspirations - 100% unit test coverage, minimize total dependencies, pedantic static analysis, and
delete unused code. A javascript-build package starts at the limit of each one the build can
enforce:

- **100% unit test coverage** - [make cover](#cover) fails below 100% line, branch, and function
  coverage of "lib" and "test".
- **Minimize total dependencies** - tests run with Node's built-in test runner and coverage. The build
  installs only simple-esm-lint (which has zero dependencies of its own) and jsdoc as development
  dependencies, each pinned to its latest release series. Nothing is added to your package's runtime
  dependencies.
- **Pedantic static analysis** - [make lint](#lint) runs simple-esm-lint on all source, tests
  included, and fails on any warning.
- **Delete unused code** - the coverage and lint gates find it; deleting it is up to you.

Keep it that way: don't lower the coverage threshold, don't disable lint rules wholesale, and keep
your package's runtime dependencies at or near zero.

If your package is Responsibly Maintained, add the badge to its README:

~~~ markdown
[![Responsible Maintenance](https://craigahobbs.github.io/responsible-maintenance/badge.svg)](https://craigahobbs.github.io/responsible-maintenance/)
~~~


## Coding Agents

[CLAUDE.md](CLAUDE.md) is for coding agents working **in this repository**.

[SKILL.md](SKILL.md) is for agents working in **downstream** javascript-build packages. Load it from
`../javascript-build/SKILL.md` if that file exists, otherwise from the raw source
[https://raw.githubusercontent.com/craigahobbs/javascript-build/main/SKILL.md](https://raw.githubusercontent.com/craigahobbs/javascript-build/main/SKILL.md).

The skill covers the build workflow and three procedures an agent can be asked for by name: the
**profile-guided optimization loop**, the **simplification loop**, and the **pre-publish work**. It
pairs with the
[Responsible Maintenance skill](https://craigahobbs.github.io/responsible-maintenance/SKILL.md),
which states the aspirations the build enforces.

Consumer `CLAUDE.md` files should point at those locations and keep only package-specific
contracts locally.

This README remains the human reference for targets and variables. Do not duplicate that
catalog in the skill or in consumer `CLAUDE.md` files.


## Make Targets

javascript-build exposes build commands as "phony" make targets. For example, to run all pre-commit
targets, use the `commit` target:

~~~
make commit
~~~

The following targets are available:

### commit

Execute the [test](#test), [lint](#lint), [doc](#doc), and [cover](#cover) targets. This target
should be run prior to any commit.

### test

Run the unit tests in the "test" directory.

To run a single unit test, use the "TEST" make variable:

~~~
make test TEST='My Test'
~~~

### icons

Render the package's SVG icon into PNG files - for example, a favicon's fallback, a home screen's
icon, and an application manifest's icons. The renderer, "tools/icons.js", is javascript-build's
own: it has no dependencies and runs anywhere Node does. Run the target after changing the icon, and
commit the PNG files.

To use it, set `USE_ICONS` before the base makefile's include:

~~~ make
USE_ICONS := 1

include Makefile.base
~~~

The renderer is installed with the development dependencies - copied from `JAVASCRIPT_BUILD_DIR` if
that directory has it, and downloaded otherwise. If you set `USE_ICONS` after they're installed, run
`make clean` first.

The icon is "static/icon.svg" (`ICONS_SVG`), and its PNG files are written beside it (`ICONS_DIR`):

- "favicon-32.png" - the favicon's fallback, for browsers that don't show an SVG favicon
- "apple-touch-icon.png" - the home screen's icon (180 x 180)
- "icon-192.png" and "icon-512.png" - the application manifest's icons
- "icon-maskable-512.png" - the application manifest's maskable icon, the icon at 80% (in Android's
  safe zone)

Each, but the favicon's, is a full square over the icon's background color - the fill of the icon's
first shape, a rect that fills its view box - and the system rounds its corners.

To render other files, set `ICONS_RENDERS` instead - a list of renders, each
"name:size:iconSize:background": the PNG file's name (without ".png"), its width and height in
pixels, the icon's width and height in pixels (centered), and the background - "transparent",
"icon" (the icon's background color), or a hex color ("005090"). The default renders are
`ICONS_RENDERS_DEFAULT`, so to add one, use a recursive assignment:

~~~ make
ICONS_RENDERS = $(ICONS_RENDERS_DEFAULT) icon-1024:1024:1024:icon

include Makefile.base
~~~

The renderer draws a subset of SVG: the elements "rect", "circle", "ellipse", "polygon", "polyline",
and "path" (the commands M, L, H, V, A, and Z), each with "fill", "stroke" (a hex color or "none"),
and "stroke-width". Strokes have round joins, and an open stroked path must have round caps
(`stroke-linecap="round"`). Anything else is an error, rather than an icon drawn wrong.

### lint

Run [simple-esm-lint](https://github.com/craigahobbs/simple-esm-lint#readme) on the JavaScript
source files under the "lib" and "test" directories. simple-esm-lint needs no configuration file:
its rules match javascript-build's former ESLint configuration. Disable a rule for all files with
simple-esm-lint's `--disable RULE` option in `LINT_ARGS`, or in part of a file with a
`simple-esm-lint-disable` directive comment.

### doc

Run jsdoc on JavaScript source files under the "lib" directory. The HTML documentation index is
located at "build/doc/index.html".

### cover

Run unit tests with Node's built-in coverage. By default, "make cover" fails if coverage is less than
100%. It lists the lines, branches, and functions that aren't covered, and the HTML coverage report is
located at "build/coverage/index.html".

The list and the HTML report are from javascript-build's own coverage reporter, "tools/coverage.js",
which has no dependencies. It's also an error if a covered module is imported with a query or fragment
("file.js?1"), which splits its coverage.

To cover other directories, or to exclude files, add Node's
[coverage options](https://nodejs.org/api/cli.html#--test-coverage-includepattern) to `COVER_ARGS`
following the base makefile include:

~~~ make
COVER_ARGS := $(COVER_ARGS) --test-coverage-include='tools/**' --test-coverage-exclude='lib/generated.js'
~~~

To ignore code that can't be covered, use Node's coverage comments. A comment must ignore every line of
a branch or function, including the line it starts on - otherwise, it isn't covered:

~~~ javascript
/* node:coverage ignore next 3 */
if (isOldPlatform) {
    usePolyfill();
}

/* node:coverage disable */
...
/* node:coverage enable */
~~~

The "TEST" make variable is supported as described in the [test](#test) target above.

### clean

Delete all development artifacts.

### superclean

Delete all development artifacts and downloaded images.

### changelog

Create and update the project's changelog file.

### publish

Publish the package to npm.

### gh-pages

Publish the application or project documentation to GitHub Pages. It first executes the `commit`
target.

The repository is then git-cloned (or pulled) to the "../\<repository-name>.gh-pages" directory, the
"gh-pages" branch is checked-out, and the directories and files defined by the "GHPAGES_SRC" make
variable are rsync-ed there. Afterward, review the changes, commit, and push to publish.

To create a "gh-pages" branch, enter the following shell commands:

~~~
git checkout --orphan gh-pages
git reset --hard
git commit --allow-empty -m "initializing gh-pages branch"
git push origin gh-pages
~~~


## Make Options

To view the commands of any make target without executing, use the "-n" make argument:

~~~
make -n test
~~~

To run targets in parallel, use the "-j" make argument. This can significantly decrease the time of
the [commit](#commit) target.

~~~
make -j commit
~~~


## Make Variables

javascript-build exposes several make variables that can be modified in your makefile following the
base makefile include. For example, to change the simple-esm-lint tool's arguments:

~~~ make
include Makefile.base

LINT_ARGS := lib/ test/ scripts/
~~~

The following variables are supported:

- `NODE_TEST_ARGS` - The `node --test` command line arguments. Default is "--test-reporter spec
  'test/\*\*/\*.js'".
  It must have exactly one `--test-reporter`, and no `--test-reporter-destination`, because the
  [cover](#cover) target adds its own.

- `COVER_ARGS` - The [cover](#cover) target's additional `node --test` command line arguments. Default is
  "--test-coverage-include='lib/\*\*' --test-coverage-include='test/\*\*' --test-coverage-lines=100
  --test-coverage-branches=100 --test-coverage-functions=100".

- `SIMPLE_ESM_LINT_VERSION` - The [simple-esm-lint](https://github.com/craigahobbs/simple-esm-lint#readme)
  package version. If empty, simple-esm-lint is not installed.

- `LINT_ARGS` - The simple-esm-lint tool's command line arguments. Default is "lib/ test/".

- `ESLINT_ARGS` - Deprecated. The default value of `LINT_ARGS`, for makefiles that predate simple-esm-lint.

- `JSDOC_VERSION` - The [jsdoc](https://www.npmjs.com/package/jsdoc) package version.

- `JSDOC_ARGS` - The jsdoc tool's command line arguments. Default is "-c jsdoc.json -r README.md lib/".

- `JSDOM_VERSION` - The [jsdom](https://www.npmjs.com/package/jsdom) package version.

- `USE_JSDOM` - If set, [jsdom](https://www.npmjs.com/package/jsdom) is added as a development dependency.


### Pre-Include Make Variables

The following make variables must be defined prior to the inclusion of the base makefile. This is
because they modify the make targets and commands that javascript-build generates on include. For
example, to override the gh-pages source directories and files:

~~~ make
GHPAGES_SRC := lib/my-static-application/

include Makefile.base
~~~

- `GHPAGES_SRC` - The gh-pages target's source directories and files. Directories must end with a
  slash ("/"). Default is "build/doc/".

- `NODE_IMAGE` - The Node image for the `USE_DOCKER` and `USE_PODMAN` options. Default is
  "node:current-slim".

- `USE_ICONS` - If set, the [icons](#icons) target renders the default PNG files
  (`ICONS_RENDERS_DEFAULT`), and its renderer is installed with the development dependencies.

- `ICONS_RENDERS` - The [icons](#icons) target's PNG renders, "name:size:iconSize:background".
  Default is `ICONS_RENDERS_DEFAULT` if `USE_ICONS` is set. If empty, there is no icons target, and
  its renderer isn't installed.

- `ICONS_SVG` - The [icons](#icons) target's SVG icon. Default is "static/icon.svg".

- `ICONS_DIR` - The directory of the [icons](#icons) target's PNG files. Default is the SVG icon's
  directory.

- `JAVASCRIPT_BUILD_DIR` - The javascript-build directory, from which the [cover](#cover) target's
  reporter and the [icons](#icons) target's renderer are copied (if they're there - otherwise, they're
  downloaded). Default is "../javascript-build", as in the basic "Makefile".


### Other Make Variables

- `USE_DOCKER` - Use [Docker](https://www.docker.com/products/docker-desktop/) and test with the official Node image.

  ~~~
  make commit USE_DOCKER=1
  ~~~

- `USE_PODMAN` - Use [podman](https://podman.io/) and test with the official Node image.

  ~~~
  make commit USE_PODMAN=1
  ~~~


## Extending javascript-build

All of the javascript-build [targets](#make-targets) may be extended either by adding additional
commands or adding a target dependency. Add additional commands to execute when a target (and all
its dependencies) is complete:

~~~ make
commit:
	@echo 'Build succeeded!'
~~~

Add a target dependency when you want the new dependency to execute in parallel (for
[parallel builds](#make-options)):

~~~ make
.PHONY: other-stuff
other-stuff:
    # do stuff...

commit: other-stuff
~~~


## Make Tips and Tricks

### Embed JavaScript in a Makefile

JavaScript can be embedded in a makefile by first defining the JavaScript script, exporting the
script, and executing the script with Node's "-e" argument. Make variables can even be incorporated
into the JavaScript script. Here's an example:

~~~ make
TITLE := Hello, World!
COUNT := 3

define JAVASCRIPT_SCRIPT
console.log('$(TITLE)');
for (let x = 1; x < $(COUNT) + 1; x++) {
    console.log(`x = $${x}`);
}
endef
export JAVASCRIPT_SCRIPT

.PHONY: javascript-script
javascript-script:
	node --input-type=module -e "$$JAVASCRIPT_SCRIPT"
~~~

Running make yields the following output:

~~~
Hello, World!
x = 1
x = 2
x = 3
~~~
