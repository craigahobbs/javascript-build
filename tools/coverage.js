// Licensed under the MIT License
// https://github.com/craigahobbs/javascript-build/blob/main/LICENSE

// javascript-build's coverage reporter - a "node --test" reporter, with no dependencies, that lists the code that isn't
// covered and writes the HTML coverage report, build/coverage/index.html.
//
//     node --test --experimental-test-coverage --test-reporter ./coverage.js --test-reporter-destination stdout
//
// It goes beside another reporter. Node's own reporters show a file's uncovered lines, but only the percentages of its
// covered branches and functions - not where the uncovered ones are.
//
// A module that's imported with a query or fragment ("file.js?1") is an error, and fails the test run. Node covers each URL
// as a file of its own, so the module's coverage is split between them.
//
// The coverage is Node's "test:coverage" event - https://nodejs.org/api/test.html#event-testcoverage

import {join, relative} from 'node:path';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import process from 'node:process';


// The most characters of a source line to list
const SOURCE_LENGTH = 100;


// Find a covered file's misses, in line order - each with its type ("line", "branch", or "function"), and its first and
// last lines. A branch or function that starts on an uncovered line is part of that line's miss.
export function findMisses(file) {
    const misses = [];
    for (const {line, count} of file.lines) {
        if (count === 0) {
            const last = misses.at(-1);
            if (last !== undefined && last.end === line - 1) {
                last.end = line;
            } else {
                misses.push({'type': 'line', 'start': line, 'end': line});
            }
        }
    }

    // The event has no lines for the ignored lines, but it has the branches and functions that start on them - as not
    // covered, though one is covered if all of its lines are ignored. The event doesn't say which are, so it's a guess: one
    // is a miss if the line after its ignored lines isn't covered (as it is when its ignore comment is too short) and isn't
    // where another that's not covered starts. If that doesn't account for all of the misses, any of them may be one.
    const lineCounts = new Map(file.lines.map(({line, count}) => [line, count]));
    const uncoveredLines = new Set([...file.branches, ...file.functions].filter(({count}) => count === 0).map(({line}) => line));
    for (const [type, items, missCount] of [
        ['branch', file.branches, file.totalBranchCount - file.coveredBranchCount],
        ['function', file.functions, file.totalFunctionCount - file.coveredFunctionCount]
    ]) {
        const uncovered = items.filter(({count}) => count === 0);
        const notIgnored = uncovered.filter(({line}) => lineCounts.has(line));
        const partlyIgnored = uncovered.filter(({line}) => {
            const next = file.lines.find((fileLine) => fileLine.line > line);
            return !lineCounts.has(line) && next?.count === 0 && !uncoveredLines.has(next.line);
        });
        const guess = notIgnored.length + partlyIgnored.length === missCount ? [...notIgnored, ...partlyIgnored] : uncovered;
        for (const line of new Set((notIgnored.length < missCount ? guess : notIgnored).map((item) => item.line))) {
            if (lineCounts.get(line) !== 0) {
                misses.push({type, 'start': line, 'end': line});
            }
        }
    }
    return misses.sort((miss1, miss2) => miss1.start - miss2.start);
}


// Escape HTML text
function escapeHTML(text) {
    return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
}


// Create the HTML coverage report - the files' coverage, and each file's source with its misses marked
export function coverageHTML(files, totals) {
    const row = (nameHTML, item, missesHTML) => {
        const percents = [item.coveredLinePercent, item.coveredBranchPercent, item.coveredFunctionPercent];
        const cells = percents.map((percent) => `<td${percent < 100 ? ' class="miss"' : ''}>${percent.toFixed(2)}</td>`);
        return `<tr><td>${nameHTML}</td>${cells.join('')}<td>${missesHTML}</td></tr>`;
    };

    const rows = files.map(({name, file, misses}, ixFile) => row(
        `<a href="#f${ixFile}">${escapeHTML(name)}</a>`,
        file,
        misses.map(({start, end}) => `<a href="#f${ixFile}-${start}">${start === end ? start : `${start}-${end}`}</a>`).join(' ')
    ));

    const sources = files.map(({name, file, sourceLines, misses}, ixFile) => {
        const lineCounts = new Map(file.lines.map(({line, count}) => [line, count]));
        const lineTypes = new Map(misses.filter(({type}) => type !== 'line').map(({type, start}) => [start, type]));
        const linesHTML = sourceLines.map((text, ixLine) => {
            const count = lineCounts.get(ixLine + 1);
            const type = lineTypes.get(ixLine + 1);
            const missHTML = count === 0 ? ' class="miss"' : (type === undefined ? '' : ` class="part" title="${type} not covered"`);
            const countText = (count === undefined ? 'ignored' : `${count}x`).padStart(9);
            const lineText = `${ixLine + 1}`.padStart(6);
            return `<span id="f${ixFile}-${ixLine + 1}"${missHTML}><i>${countText} ${lineText}</i>  ${escapeHTML(text)}</span>`;
        });
        return `<details id="f${ixFile}"${misses.length === 0 ? '' : ' open'}><summary>${escapeHTML(name)}</summary>
<pre>${linesHTML.join('\n')}</pre>
</details>`;
    });

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Coverage</title>
<style>
:root { color-scheme: light dark; font-family: sans-serif; }
th, td { padding: 0.2em 0.8em; text-align: right; }
th:first-child, td:first-child, th:last-child, td:last-child { text-align: left; }
summary { cursor: pointer; padding: 0.3em 0; }
pre { overflow-x: auto; line-height: 1.4; }
i { font-style: normal; opacity: 0.6; user-select: none; }
.miss { background: light-dark(#ffd0d0, #702020); }
.part { background: light-dark(#fff0b0, #605010); }
</style>
</head>
<body>
<h1>Coverage</h1>
<table>
<tr><th>File</th><th>% Lines</th><th>% Branches</th><th>% Functions</th><th>Not covered</th></tr>
${rows.join('\n')}
${row('All files', totals, '')}
</table>
${sources.join('\n')}
</body>
</html>
`;
}


// The reporter - an async generator of the report's text, from the test runner's events
export default async function *coverageReporter(events) {
    for await (const {type, data} of events) {
        if (type === 'test:coverage') {
            const {workingDirectory, totals} = data.summary;
            const files = data.summary.files.map((file) => ({
                'name': relative(workingDirectory, file.path),
                file,
                'sourceLines': readFileSync(file.path, 'utf8').replace(/\r?\n$/, '').split(/\r?\n/),
                'misses': findMisses(file)
            }));

            const coverageDir = join(workingDirectory, 'build', 'coverage');
            mkdirSync(coverageDir, {'recursive': true});
            writeFileSync(join(coverageDir, 'index.html'), coverageHTML(files, totals));

            // A file that's listed more than once is covered as more than one file, as one that's imported with a query or
            // fragment is - its misses aren't what's wrong
            const names = files.map(({name}) => name);
            const queryNames = new Set(names.filter((name, ixName) => names.indexOf(name) !== ixName));
            for (const name of queryNames) {
                process.exitCode = 1;
                yield `${name}: error: Node covered this module more than once, so its coverage is split. That happens when ` +
                    'it\'s imported with a query or fragment ("?" or "#") - import it without one, and reset its state or use ' +
                    'another test file if a test needs a fresh module\n';
            }

            for (const {name, sourceLines, misses} of files.filter((file) => !queryNames.has(file.name))) {
                for (const miss of misses) {
                    const [lines, types] = miss.start === miss.end ? [miss.start, miss.type] : [`${miss.start}-${miss.end}`, 'lines'];
                    yield `${name}:${lines}: ${types} not covered: ${sourceLines[miss.start - 1].trim().slice(0, SOURCE_LENGTH)}\n`;
                }
            }
        }
    }
}
