# Licensed under the MIT License
# https://github.com/craigahobbs/javascript-build/blob/main/LICENSE


.PHONY: help
help:
	@echo 'usage: make [changelog|clean|commit|superclean|test|test-creator|test-tools]'


.PHONY: commit
commit: test


.PHONY: clean
clean:
	rm -rf build/ test-actual/


.PHONY: gh-pages
gh-pages:


.PHONY: superclean
superclean: clean


.PHONY: test
test:
	rm -rf test-actual/
	@echo Tests completed - all passed


# Test rule function - name, make args
define TEST_RULE
.PHONY: test-$(strip $(1))
test-$(strip $(1)):
	@echo 'Testing "$(strip $(1))"...'
	mkdir -p test-actual/
	($(MAKE) -C tests/$(strip $(1))/ -n --no-print-directory$(if $(strip $(2)), $(strip $(2)))) \
		| sed -E -e "s/^(make\[)[0-9]+(\].*: Nothing to be done for )[\`']/\1X\2'/" -e 's/^[[:space:]]+//' \
		> test-actual/$(strip $(1)).txt
	diff test-actual/$(strip $(1)).txt test-expected/$(strip $(1)).txt
	rm test-actual/$(strip $(1)).txt

test: test-$(strip $(1))
endef


# Un-export base makefile variables
unexport USE_DOCKER
unexport USE_PODMAN


# Don't test anything OS-specific
OS := Unknown


# Tests
$(eval $(call TEST_RULE, changelog, changelog))
$(eval $(call TEST_RULE, changelog-use-docker, changelog USE_DOCKER=1))
$(eval $(call TEST_RULE, changelog-use-docker-2, changelog USE_DOCKER=1))
$(eval $(call TEST_RULE, changelog-use-podman, changelog USE_PODMAN=1))
$(eval $(call TEST_RULE, changelog-use-podman-2, changelog USE_PODMAN=1))
$(eval $(call TEST_RULE, clean, clean))
$(eval $(call TEST_RULE, commit, commit))
$(eval $(call TEST_RULE, commit-2, commit))
$(eval $(call TEST_RULE, commit-use-docker, commit USE_DOCKER=1))
$(eval $(call TEST_RULE, commit-use-docker-2, commit USE_DOCKER=1))
$(eval $(call TEST_RULE, commit-use-podman, commit USE_PODMAN=1))
$(eval $(call TEST_RULE, commit-use-podman-2, commit USE_PODMAN=1))
$(eval $(call TEST_RULE, cover, cover))
$(eval $(call TEST_RULE, cover-2, cover))
$(eval $(call TEST_RULE, cover-args, cover TEST='My Test'))
$(eval $(call TEST_RULE, doc, doc))
$(eval $(call TEST_RULE, doc-2, doc))
$(eval $(call TEST_RULE, gh-pages, gh-pages))
$(eval $(call TEST_RULE, gh-pages-2, gh-pages))
$(eval $(call TEST_RULE, help))
$(eval $(call TEST_RULE, icons, icons))
$(eval $(call TEST_RULE, icons-2, icons USE_DOCKER=1))
$(eval $(call TEST_RULE, lint, lint))
$(eval $(call TEST_RULE, lint-2, lint))
$(eval $(call TEST_RULE, lint-no-install, lint))
$(eval $(call TEST_RULE, publish, publish))
$(eval $(call TEST_RULE, publish-2, publish))
$(eval $(call TEST_RULE, superclean, superclean))
$(eval $(call TEST_RULE, test, test))
$(eval $(call TEST_RULE, test-2, test))
$(eval $(call TEST_RULE, test-use-jsdom, test))


# Test the javascript-build Creator, a BareScript application - TEST='name' runs one test
.PHONY: test-creator
test-creator: build/venv-creator.build
	build/venv-creator/$(VENV_BIN)/bare -d -m creator/test/runTests.bare$(if $(TEST), -v vUnittestTest "'$(TEST)'")
	build/venv-creator/$(VENV_BIN)/bare -x -m creator/*.bare creator/test/test*.bare
	build/venv-creator/$(VENV_BIN)/bare -s -m creator/test/runTests.bare

test: test-creator


# The README's minimum Node version is Makefile.base's
.PHONY: test-node-version
test-node-version:
	@NODE_VERSION_MIN=$$(sed -n 's/^NODE_VERSION_MIN := //p' Makefile.base); \
		if ! grep -q "requires Node.js $$NODE_VERSION_MIN or later" README.md; then \
			echo "error: README.md has the wrong minimum Node.js version - change it to \"requires Node.js $$NODE_VERSION_MIN or later\"," \
				"to match NODE_VERSION_MIN in Makefile.base"; exit 1; fi

test: test-node-version


# The tools' Node - the container's with USE_DOCKER or USE_PODMAN, as Makefile.base's NODE_SHELL
NODE_IMAGE := node:current-slim
ifneq '$(USE_DOCKER)' ''
NODE_SHELL := docker run -i --rm -u `id -u`:`id -g` -v $$HOME:$$HOME -v `pwd`:`pwd` -w `pwd` -e HOME=$$HOME $(NODE_IMAGE)
else ifneq '$(USE_PODMAN)' ''
NODE_SHELL := podman run -i --rm -v $$HOME:$$HOME -v `pwd`:`pwd` -w `pwd` -e HOME=$$HOME $(NODE_IMAGE)
endif


# Test the tools (tools/) - 100% coverage (Node's) and simple-esm-lint; TEST='name' runs one test
.PHONY: test-tools
test-tools:
	$(NODE_SHELL) node --test --test-reporter spec --experimental-test-coverage --test-coverage-include='tools/*.js' \
		--test-coverage-lines=100 --test-coverage-branches=100 --test-coverage-functions=100$(if $(TEST), --test-name-pattern '$(TEST)') \
		'tools/tests/*.js'
	$(NODE_SHELL) npx --yes simple-esm-lint@'~1.0' tools/

test: test-tools


build/venv-creator.build:
	python3 -m venv --upgrade-deps build/venv-creator
	build/venv-creator/$(VENV_BIN)/pip -q install --progress-bar off bare-script
	touch $@


.PHONY: changelog
changelog: build/venv.build
	build/venv/$(VENV_BIN)/simple-git-changelog


build/venv.build:
	python3 -m venv --upgrade-deps build/venv
	build/venv/$(VENV_BIN)/pip -q install --progress-bar off simple-git-changelog
	touch $@


# Windows support
VENV_BIN := bin
ifeq '$(OS)' 'Windows_NT'
ifeq ($(shell python3 -c "import sysconfig; print(sysconfig.get_preferred_scheme('user'))"),nt_user)
VENV_BIN := Scripts
endif
endif
