// Licensed under the MIT License
// https://github.com/craigahobbs/javascript-build/blob/main/LICENSE

import coverageReporter, {coverageHTML, findMisses} from '../coverage.js';
import {dirname, join} from 'node:path';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import process from 'node:process';
import {spawnSync} from 'node:child_process';
import test from 'node:test';
import {tmpdir} from 'node:os';


// What javascript-build waits on Node for - each is a workaround, or a wait, that ends when a Node release fixes it. Each
// has a test, below, that finds that release, and says when it's time to clean up:
//
// 1. An issue's test fails with the first Node that fixes it. Set the issue's "fixedVersion" and "removeDate" (six months
//    later) as the failure says. From then, its test passes with or without the fix - the workaround stays, for the Nodes
//    that don't have the fix.
//
// 2. From its "removeDate", the issue's test fails again, and says what to do: its "then"; remove the issue, and make its
//    test assert the fix alone; and raise the minimum Node version (Makefile.base's NODE_VERSION_MIN and the README's) to
//    at least its "fixedVersion". If that's newer than Node's Active LTS release, set "removeDate" later instead.
//
// Nothing fixes an issue that isn't reported to Node, until it is. Remove all of this with the last issue.
const nodeIssues = {
    // Coverage is experimental - there's no "--test-coverage" option. https://github.com/nodejs/node/issues/63506
    'stableOption': {
        'fixedVersion': null,
        'removeDate': null,
        'then': 'replace "--experimental-test-coverage" with "--test-coverage" (Makefile.base, Makefile, the tests, and the docs)'
    },

    // Merging the test processes' coverage drops a block that none of them ran, so a coverage gate passes that shouldn't.
    // There's no workaround - with the fix, a package's "make cover" may find code that isn't covered.
    // https://github.com/nodejs/node/issues/66860
    'falsePass': {
        'fixedVersion': null,
        'removeDate': null,
        'then': null
    },

    // A module is covered as a file of its own for each query or fragment that it's imported with, so its coverage is
    // split. The workaround is the coverage reporter's error. It isn't reported to Node.
    'importQuery': {
        'fixedVersion': null,
        'removeDate': null,
        'then': 'remove the "covered this module more than once" error (tools/coverage.js, its tests, README.md, and SKILL.md)'
    },

    // The coverage event has an ignored branch or function as not covered (its count is 0), though the event's totals
    // count it as covered. The workaround is findMisses's guess at which of them the totals count. It's fixed when
    // both are: branches' are https://github.com/nodejs/node/pull/63627 - functions' aren't reported to Node.
    'ignoredCount': {
        'fixedVersion': null,
        'removeDate': null,
        'then': 'list every branch and function that the event has as not covered, without the guess (findMisses, and its tests)'
    }
};


// Create a test:coverage event's file from its lines' counts (null for an ignored line), its uncovered branches' and
// functions' lines, and the number of them that aren't covered
function coverageFile(counts, branches = [], functions = [], branchMisses = branches.length, functionMisses = functions.length) {
    return {
        'path': '/work/lib/a.js',
        'totalBranchCount': branches.length + 1,
        'coveredBranchCount': branches.length + 1 - branchMisses,
        'totalFunctionCount': functions.length + 1,
        'coveredFunctionCount': functions.length + 1 - functionMisses,
        'coveredLinePercent': 100,
        'coveredBranchPercent': 100,
        'coveredFunctionPercent': 100,
        'lines': counts.map((count, ix) => ({'line': ix + 1, count})).filter(({count}) => count !== null),
        'branches': [{'line': 1, 'count': 1}, ...branches.map((line) => ({line, 'count': 0}))],
        'functions': [{'name': 'covered', 'line': 1, 'count': 1}, ...functions.map((line) => ({'name': '', line, 'count': 0}))]
    };
}


// Run node in a project (its files' text by path) - its HTML coverage report is null if there's none
function runNode(files, args) {
    const tempDir = mkdtempSync(join(tmpdir(), 'testCoverage-'));
    try {
        for (const [path, text] of Object.entries({'package.json': '{"type": "module"}', ...files})) {
            mkdirSync(dirname(join(tempDir, path)), {'recursive': true});
            writeFileSync(join(tempDir, path), text);
        }

        // Without this test run's context, which would stop the project's
        const env = {...process.env};
        delete env.NODE_TEST_CONTEXT;
        const {status, stdout, stderr} = spawnSync(process.execPath, args, {'cwd': tempDir, 'encoding': 'utf8', env});
        const htmlPath = join(tempDir, 'build', 'coverage', 'index.html');
        return {status, stdout, stderr, 'html': existsSync(htmlPath) ? readFileSync(htmlPath, 'utf8') : null};
    } finally {
        rmSync(tempDir, {'recursive': true});
    }
}


// Run the tests of a project with coverage, as "make cover" does
function runCover(files) {
    return runNode(files, [
        '--test', '--experimental-test-coverage', '--test-coverage-include-all', '--test-coverage-exclude=node_modules/**',
        `--test-reporter=${new URL('../coverage.js', import.meta.url).href}`, '--test-reporter-destination=stdout',
        '--test-coverage-include=lib/**', '--test-coverage-include=test/**',
        '--test-coverage-lines=100', '--test-coverage-branches=100', '--test-coverage-functions=100',
        'test/**/*.js'
    ]);
}


test('findMisses', () => {
    assert.deepEqual(findMisses(coverageFile([1, 2, 1])), []);

    // Consecutive uncovered lines are one miss
    assert.deepEqual(findMisses(coverageFile([1, 0, 0, 1, 0])), [
        {'type': 'line', 'start': 2, 'end': 3},
        {'type': 'line', 'start': 5, 'end': 5}
    ]);

    // Branches and functions, in line order - once per line, and not on an uncovered line
    assert.deepEqual(findMisses(coverageFile([1, 1, 0, 1], [4, 4, 3], [2, 3, 4])), [
        {'type': 'function', 'start': 2, 'end': 2},
        {'type': 'line', 'start': 3, 'end': 3},
        {'type': 'branch', 'start': 4, 'end': 4},
        {'type': 'function', 'start': 4, 'end': 4}
    ]);
});


test('findMisses, ignored lines', () => {
    // All of the branch's and the function's lines are ignored
    assert.deepEqual(findMisses(coverageFile([1, null, null, 1], [2], [3], 0, 0)), []);
    assert.deepEqual(findMisses(coverageFile([1, null, null, 1], [2, 4], [], 1)), [{'type': 'branch', 'start': 4, 'end': 4}]);

    // Only some of the branch's lines are ignored (its ignore comment is too short), so it's not covered - a branch and a
    // function that are all ignored are
    assert.deepEqual(findMisses(coverageFile([1, null, null, 1, null, 0, 0, 1, null], [2, 5], [9], 1, 0)), [
        {'type': 'branch', 'start': 5, 'end': 5},
        {'type': 'line', 'start': 6, 'end': 7}
    ]);

    // A function that's all ignored, before one that isn't covered, and one whose ignore comment is too short, before a
    // line that's covered - any two of the three are not covered
    assert.deepEqual(findMisses(coverageFile([1, 1, null, null, null, 0, 0, 0, 1, 1, null, null, 1, 1], [], [3, 6, 11], 0, 2)), [
        {'type': 'function', 'start': 3, 'end': 3},
        {'type': 'line', 'start': 6, 'end': 8},
        {'type': 'function', 'start': 11, 'end': 11}
    ]);

    // Only some of the function's lines are ignored, and the line after them is covered - it, or the function that's
    // ignored to the end of the file, is not covered
    assert.deepEqual(findMisses(coverageFile([1, null, 1, 1, null], [], [2, 5], 0, 1)), [
        {'type': 'function', 'start': 2, 'end': 2},
        {'type': 'function', 'start': 5, 'end': 5}
    ]);
});


test('coverageHTML', () => {
    const file = {...coverageFile([3, 0, 0, null, 1], [5]), 'coveredLinePercent': 60, 'coveredBranchPercent': 50};
    const sourceLines = ['if (a < b && c) {', '2', '3', '4', '5'];
    const files = [
        {'name': 'lib/a&b.js', file, sourceLines, 'misses': findMisses(file)},
        {'name': 'lib/c.js', 'file': coverageFile([1]), 'sourceLines': ['1'], 'misses': []}
    ];
    const html = coverageHTML(files, {'coveredLinePercent': 66.666, 'coveredBranchPercent': 75, 'coveredFunctionPercent': 100});
    assert.deepEqual(html.split('\n').filter((line) => /^<(?:tr|details|pre|span)/.test(line)), [
        '<tr><th>File</th><th>% Lines</th><th>% Branches</th><th>% Functions</th><th>Not covered</th></tr>',
        '<tr><td><a href="#f0">lib/a&amp;b.js</a></td><td class="miss">60.00</td><td class="miss">50.00</td><td>100.00</td>' +
            '<td><a href="#f0-2">2-3</a> <a href="#f0-5">5</a></td></tr>',
        '<tr><td><a href="#f1">lib/c.js</a></td><td>100.00</td><td>100.00</td><td>100.00</td><td></td></tr>',
        '<tr><td>All files</td><td class="miss">66.67</td><td class="miss">75.00</td><td>100.00</td><td></td></tr>',
        '<details id="f0" open><summary>lib/a&amp;b.js</summary>',
        '<pre><span id="f0-1"><i>       3x      1</i>  if (a &lt; b &amp;&amp; c) {</span>',
        '<span id="f0-2" class="miss"><i>       0x      2</i>  2</span>',
        '<span id="f0-3" class="miss"><i>       0x      3</i>  3</span>',
        '<span id="f0-4"><i>  ignored      4</i>  4</span>',
        '<span id="f0-5" class="part" title="branch not covered"><i>       1x      5</i>  5</span></pre>',
        '<details id="f1"><summary>lib/c.js</summary>',
        '<pre><span id="f1-1"><i>       1x      1</i>  1</span></pre>'
    ]);
});


test('coverageReporter', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'testCoverage-'));
    try {
        const path = join(tempDir, 'a.js');
        writeFileSync(path, `one\r\n  two\r\nthree\r\n    ${'4'.repeat(101)}\r\n`);
        const files = [{...coverageFile([1, 0, 0, 1, 1], [4]), path}];
        const totals = {'coveredLinePercent': 60, 'coveredBranchPercent': 50, 'coveredFunctionPercent': 100};
        const texts = [];
        for await (const text of coverageReporter([
            {'type': 'test:pass', 'data': {}},
            {'type': 'test:coverage', 'data': {'summary': {'workingDirectory': tempDir, files, totals}}}
        ])) {
            texts.push(text);
        }
        assert.deepEqual(texts, ['a.js:2-3: lines not covered: two\n', `a.js:4: branch not covered: ${'4'.repeat(100)}\n`]);
        const html = readFileSync(join(tempDir, 'build', 'coverage', 'index.html'), 'utf8');
        assert.match(html, /<i> {7}0x {6}2<\/i> {4}two<\/span>\n/);
        assert.match(html, /<span id="f0-4"[^\n]+<\/span><\/pre>/);
    } finally {
        rmSync(tempDir, {'recursive': true});
    }
});


test('coverageReporter, imported with a query', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'testCoverage-'));
    const {exitCode} = process;
    try {
        const path = join(tempDir, 'a.js');
        writeFileSync(path, 'one\ntwo\n');
        const files = [{...coverageFile([1, 0]), path}, {...coverageFile([0, 1]), path}];
        const totals = {'coveredLinePercent': 50, 'coveredBranchPercent': 100, 'coveredFunctionPercent': 100};
        const texts = [];
        for await (const text of coverageReporter([
            {'type': 'test:coverage', 'data': {'summary': {'workingDirectory': tempDir, files, totals}}}
        ])) {
            texts.push(text);
        }
        assert.equal(process.exitCode, 1);
        assert.deepEqual(texts, [
            'a.js: error: Node covered this module more than once, so its coverage is split. That happens when it\'s ' +
                'imported with a query or fragment ("?" or "#") - import it without one, and reset its state or use another ' +
                'test file if a test needs a fresh module\n'
        ]);
    } finally {
        process.exitCode = exitCode;
        rmSync(tempDir, {'recursive': true});
    }
});


// Check a Node issue that this Node fixes (or doesn't), today - what to do about it, or null
function nodeIssueError(name, {fixedVersion, removeDate, then}, fixed, today, nodeVersion) {
    const where = `nodeIssues' "${name}" (tools/tests/testCoverage.js)`;
    if (removeDate !== null && today >= removeDate) {
        if (!fixed) {
            return `It's time to clean up ${where}, but Node ${nodeVersion} doesn't have its fix (Node ${fixedVersion} does) - ` +
                'update Node, and run this again';
        }
        const steps = [
            ...(then === null ? [] : [then]),
            'remove the issue, and make its test assert the fix alone',
            `raise the minimum Node version to at least ${fixedVersion}`
        ];
        return `It's time to clean up ${where}, unless Node ${fixedVersion} is newer than Node's Active LTS release - then, set ` +
            `its "removeDate" later. To clean up: ${steps.join('; ')}`;
    } else if (fixed && fixedVersion === null) {
        const date = new Date(today);
        date.setUTCMonth(date.getUTCMonth() + 6);
        return `Node ${nodeVersion} fixes ${where} - set its "fixedVersion" to "${nodeVersion}" and its "removeDate" to ` +
            `"${date.toISOString().slice(0, 10)}"`;
    }
    return null;
}


// Check a Node issue that this Node fixes (or doesn't)
function assertNodeIssue(name, fixed) {
    const error = nodeIssueError(name, nodeIssues[name], fixed, new Date().toISOString().slice(0, 10), process.versions.node);
    if (error !== null) {
        assert.fail(error);
    }
}


test('nodeIssueError', () => {
    const issue = {'fixedVersion': null, 'removeDate': null, 'then': 'remove its workaround'};
    const fixedIssue = {...issue, 'fixedVersion': '26.20.0', 'removeDate': '2027-09-01'};
    const where = 'nodeIssues\' "issue" (tools/tests/testCoverage.js)';

    // Not fixed - and the Node release that fixes it
    assert.equal(nodeIssueError('issue', issue, false, '2027-03-01', '26.19.0'), null);
    assert.equal(
        nodeIssueError('issue', issue, true, '2027-03-01', '26.20.0'),
        `Node 26.20.0 fixes ${where} - set its "fixedVersion" to "26.20.0" and its "removeDate" to "2027-09-01"`
    );

    // Fixed - with or without the fix, until it's time to clean up
    assert.equal(nodeIssueError('issue', fixedIssue, true, '2027-03-01', '26.20.0'), null);
    assert.equal(nodeIssueError('issue', fixedIssue, false, '2027-08-31', '26.19.0'), null);
    const cleanUp = `It's time to clean up ${where}, unless Node 26.20.0 is newer than Node's Active LTS release - then, set ` +
        'its "removeDate" later. To clean up: ';
    assert.equal(
        nodeIssueError('issue', fixedIssue, true, '2027-09-01', '26.20.0'),
        `${cleanUp}remove its workaround; remove the issue, and make its test assert the fix alone; raise the minimum Node ` +
            'version to at least 26.20.0'
    );
    assert.equal(
        nodeIssueError('issue', {...fixedIssue, 'then': null}, true, '2028-01-01', '26.21.0'),
        `${cleanUp}remove the issue, and make its test assert the fix alone; raise the minimum Node version to at least 26.20.0`
    );

    // It's time to clean up, with a Node that doesn't have the fix
    assert.equal(
        nodeIssueError('issue', fixedIssue, false, '2027-09-01', '26.19.0'),
        `It's time to clean up ${where}, but Node 26.19.0 doesn't have its fix (Node 26.20.0 does) - update Node, and run this again`
    );

    // Every issue has a test that checks it, and both its fixed version and its removal date, or neither
    const source = readFileSync(import.meta.filename, 'utf8');
    for (const [name, {fixedVersion, removeDate}] of Object.entries(nodeIssues)) {
        assert.ok(
            source.includes(`assertNodeIssue('${name}', fixed);`),
            `nodeIssues' "${name}" has no test that calls assertNodeIssue('${name}', fixed)`
        );
        assert.ok(
            /^(null null|\d+\.\d+\.\d+ \d{4}-\d{2}-\d{2})$/.test(`${fixedVersion} ${removeDate}`),
            `nodeIssues' "${name}" needs both its "fixedVersion" (as "26.20.0") and its "removeDate" (as "2027-09-01"), or neither`
        );
    }
});


// These run Node's test runner, so they fail if a Node release changes its coverage options, comments, or event
test('node --test, not covered', () => {
    const {status, stdout, stderr, html} = runCover({
        'lib/a.js': `\
export const callbacks = [(value) => value + 1];

export function sign(value) {
    if (value < 0) {
        return -1;
    }
    return value === 0 ? 0 : 1; // ${'x'.repeat(100)}
}
`,
        'lib/notLoaded.js': 'export const one = 1;\r\nexport const two = 2;\r\n',
        'test/testA.js': `\
import {sign} from '../lib/a.js';
import test from 'node:test';

const unused = () => null;
test('sign', () => sign(1, unused));
`
    });
    assert.equal(stderr, '');
    assert.equal(stdout, `\
${join('lib', 'a.js')}:1: function not covered: export const callbacks = [(value) => value + 1];
${join('lib', 'a.js')}:4: branch not covered: if (value < 0) {
${join('lib', 'a.js')}:5-6: lines not covered: return -1;
${join('lib', 'a.js')}:7: branch not covered: return value === 0 ? 0 : 1; // ${'x'.repeat(69)}
${join('lib', 'notLoaded.js')}:1-2: lines not covered: export const one = 1;
${join('test', 'testA.js')}:4: function not covered: const unused = () => null;
`);
    assert.equal(status, 1);
    assert.match(html, /<a href="#f0-5">5-6<\/a>/);
    assert.doesNotMatch(html, /\r/);
});


test('node --test, imported with a query', () => {
    const files = {
        'lib/a.js': `\
export function sign(value) {
    if (value < 0) {
        return -1;
    }
    return 1;
}
`,
        'lib/b.js': 'export const one = () => 1;\n'
    };
    const error = `${join('lib', 'a.js')}: error: Node covered this module more than once, so its coverage is split. That ` +
        'happens when it\'s imported with a query or fragment ("?" or "#") - import it without one, and reset its state or use ' +
        'another test file if a test needs a fresh module\n';

    // The module's misses aren't listed - another module's are
    let {status, stdout, stderr} = runCover({...files, 'test/testA.js': `\
import '../lib/b.js';
import test from 'node:test';

test('sign, negative', async () => (await import('../lib/a.js?1')).sign(-1));
test('sign, positive', async () => (await import('../lib/a.js?2')).sign(1));
`});
    const fixed = !stdout.startsWith(error);
    assert.deepEqual([status, stderr], [1, '']);
    assert.equal(stdout, `${fixed ? '' : error}${join('lib', 'b.js')}:1: function not covered: export const one = () => 1;\n`);
    assertNodeIssue('importQuery', fixed);

    // It's an error though all of the module's imports are covered
    ({status, stdout, stderr} = runCover({...files, 'test/testA.js': `\
import {one} from '../lib/b.js';
import {sign} from '../lib/a.js';
import test from 'node:test';

test('one', () => one());
test('sign', () => sign(-1) + sign(1));
test('sign, again', async () => {
    const again = await import('../lib/a.js?again');
    again.sign(-1);
    again.sign(1);
});
`}));
    assert.deepEqual([status, stdout, stderr], fixed ? [0, '', ''] : [1, error, '']);
});


test('node --test, a never-run block in a module of two test files', () => {
    const files = {
        'lib/a.js': `\
export function pick(first, second) {
    if (first) {
        if (second) {
            return 'never';
        }
        return 'first';
    }
    return 'other';
}
`,
        'test/testA.js': `\
import {pick} from '../lib/a.js';
import test from 'node:test';

test('pick', () => pick(true, false) + pick(false, false));
`
    };
    const misses = `\
${join('lib', 'a.js')}:3: branch not covered: if (second) {
${join('lib', 'a.js')}:4-5: lines not covered: return 'never';
`;

    // A test file - the block that's never run isn't covered
    let {status, stdout, stderr} = runCover(files);
    assert.deepEqual([status, stdout, stderr], [1, misses, '']);

    // Another test file, that runs nothing more of the module - with the issue, the block is covered
    ({status, stdout, stderr} = runCover({...files, 'test/testB.js': `\
import {pick} from '../lib/a.js';
import test from 'node:test';

test('pick, other', () => pick(false, false));
`}));
    const fixed = status !== 0;
    assert.deepEqual([status, stdout, stderr], fixed ? [1, misses, ''] : [0, '', '']);
    assertNodeIssue('falsePass', fixed);
});


test('node --test, ignored', () => {
    const {status, stdout, stderr, html} = runCover({
        'lib/a.js': `\
/* node:coverage ignore next */
export const callbacks = [(value) => value + 1];

/* node:coverage ignore next 3 */
export function unused() {
    return 1;
}

/* node:coverage disable */
export function disabled() {
    return 1;
}
/* node:coverage enable */
`,
        'test/testA.js': `\
import '../lib/a.js';
`
    });
    assert.deepEqual([status, stdout, stderr], [0, '', '']);
    assert.match(html, /<i> {2}ignored {6}2<\/i>/);
});


test('node --test, ignored, too few lines', () => {
    // The branch and the function whose ignore comments are too short aren't covered - those that are all ignored are
    let {status, stdout, stderr} = runCover({
        'lib/a.js': `\
export function pick(value) {
    /* node:coverage ignore next 3 */
    if (value < 0) {
        return 'negative';
    }
    /* node:coverage ignore next */
    if (value > 100) {
        return 'big';
    }
    return value === 0 ? 'zero' : 'positive';
}

/* node:coverage ignore next 3 */
export function unused() {
    return 1;
}

/* node:coverage ignore next */
export function partly() {
    return 2;
}
`,
        'test/testA.js': `\
import {pick} from '../lib/a.js';
import test from 'node:test';

test('pick', () => pick(1));
`
    });
    assert.equal(stdout, `\
${join('lib', 'a.js')}:7: branch not covered: if (value > 100) {
${join('lib', 'a.js')}:8-9: lines not covered: return 'big';
${join('lib', 'a.js')}:10: branch not covered: return value === 0 ? 'zero' : 'positive';
${join('lib', 'a.js')}:19: function not covered: export function partly() {
${join('lib', 'a.js')}:20-21: lines not covered: return 2;
`);
    assert.deepEqual([status, stderr], [1, '']);

    // A function that's all ignored, before one that isn't covered - it's listed, with the one whose ignore comment is too
    // short, because either may be the one that isn't covered
    ({status, stdout, stderr} = runCover({
        'lib/a.js': `\
export const used = () => 1;
/* node:coverage ignore next 3 */
function unused() {
    return 1;
}
function alsoUnused() {
    return 2;
}

/* node:coverage ignore next 2 */
export const partly = () => {
    return 3;
};
export const refs = [unused, alsoUnused];
`,
        'test/testA.js': `\
import {used} from '../lib/a.js';
import test from 'node:test';

test('used', () => used());
`
    }));
    assert.equal(stdout, `\
${join('lib', 'a.js')}:3: function not covered: function unused() {
${join('lib', 'a.js')}:6-8: lines not covered: function alsoUnused() {
${join('lib', 'a.js')}:11: function not covered: export const partly = () => {
`);
    assert.deepEqual([status, stderr], [1, '']);
});


test('node --test, ignored, the event', () => {
    // An ignored branch and an ignored function are covered, by the coverage event's totals
    const {status, stdout, stderr} = runNode({
        'lib/a.js': `\
/* node:coverage ignore next 3 */
export function unused() {
    return 1;
}

export function pick(value) {
    /* node:coverage ignore next 3 */
    if (value < 0) {
        return 'negative';
    }
    return 'other';
}
`,
        'test/testA.js': `\
import {pick} from '../lib/a.js';
import test from 'node:test';

test('pick', () => pick(1));
`,
        'event.js': `\
export default async function *eventReporter(events) {
    for await (const {type, data} of events) {
        if (type === 'test:coverage') {
            yield JSON.stringify(data.summary.files);
        }
    }
}
`
    }, [
        '--test', '--experimental-test-coverage', '--test-coverage-include=lib/**',
        '--test-reporter=./event.js', '--test-reporter-destination=stdout', 'test/**/*.js'
    ]);
    assert.deepEqual([status, stderr], [0, '']);
    const [file] = JSON.parse(stdout);
    assert.deepEqual([file.coveredBranchCount, file.coveredFunctionCount], [file.totalBranchCount, file.totalFunctionCount]);

    assert.deepEqual(
        [Object.keys(file.branches[0]).sort(), Object.keys(file.functions[0]).sort()],
        [['count', 'line'], ['count', 'line', 'name']]
    );

    // With the issue, they aren't covered by their counts - which are all that the event says of them
    const fixed = [...file.branches, ...file.functions].every(({count}) => count !== 0);
    assertNodeIssue('ignoredCount', fixed);
});


test('node --test-coverage', () => {
    // With the issue, coverage is experimental - "--test-coverage" isn't an option
    const {status, stderr} = spawnSync(process.execPath, ['--test-coverage', '--version'], {'encoding': 'utf8'});
    const fixed = status === 0;
    assert.equal(fixed, !stderr.includes('bad option: --test-coverage'));
    assertNodeIssue('stableOption', fixed);
});
