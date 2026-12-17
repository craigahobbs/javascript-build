// Licensed under the MIT License
// https://github.com/craigahobbs/javascript-build/blob/main/LICENSE

import {encodePNG, main, parseIcon, parseRender, renderIcon} from '../icons.js';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {Buffer} from 'node:buffer';
import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import {join} from 'node:path';
import process from 'node:process';
import {spawnSync} from 'node:child_process';
import test from 'node:test';
import {tmpdir} from 'node:os';


// An SVG icon with a 10 x 10 view box (or another)
function svg(body, viewBox = '0 0 10 10') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>`;
}


// A rendered icon's pixel ([r, g, b, a])
function pixel(pixels, size, px, py) {
    const offset = (py * size + px) * 4;
    return [...pixels.subarray(offset, offset + 4)];
}


// Render an SVG icon, size x size, and return a pixel getter
function render(svgText, size = 10, iconSize = size, background = null) {
    const pixels = renderIcon(parseIcon(svgText), size, iconSize, background);
    return (px, py) => pixel(pixels, size, px, py);
}


// The subpaths of an SVG icon's first shape, rounded to tenths
function subpaths(body) {
    return parseIcon(svg(body)).shapes[0].subpaths.map(({points, closed}) => ({
        'points': points.map(([px, py]) => [Math.round(px * 10) / 10 + 0, Math.round(py * 10) / 10 + 0]),
        closed
    }));
}


// Decode a PNG's chunks
function pngChunks(png) {
    const chunks = [];
    for (let pos = 8; pos < png.length;) {
        const length = png.readUInt32BE(pos);
        chunks.push({
            'type': png.subarray(pos + 4, pos + 8).toString('latin1'),
            'data': png.subarray(pos + 8, pos + 8 + length),
            'crc': png.readUInt32BE(pos + 8 + length)
        });
        pos += length + 12;
    }
    return chunks;
}


const white = [255, 255, 255, 255];
const black = [0, 0, 0, 255];
const transparent = [0, 0, 0, 0];


test('parseIcon', () => {
    assert.deepEqual(
        parseIcon(`<?xml version="1.0"?><!-- <g> -->${
            svg('<title>Icon</title><desc>An icon</desc><rect width="10" height="10" fill="#ffffff"/>', '0,0,10,10')
        }`),
        {
            'viewBox': [0, 0, 10, 10],
            'background': [255, 255, 255],
            'shapes': [
                {
                    'fill': [255, 255, 255],
                    'stroke': null,
                    'strokeWidth': 1,
                    'subpaths': [{'points': [[0, 0], [10, 0], [10, 10], [0, 10]], 'closed': true}]
                }
            ]
        }
    );
});


test('parseIcon, viewBox', () => {
    assert.deepEqual(parseIcon(svg('', '-5 -5 20 10')).viewBox, [-5, -5, 20, 10]);
    assert.deepEqual(parseIcon("<svg viewBox='0 0 1 2'></svg>").viewBox, [0, 0, 1, 2]);
    for (const badSVG of ['<svg></svg>', svg('', ''), svg('', '0 0 10'), svg('', '0 0 0 10'), svg('', '0 0 10 0')]) {
        assert.throws(() => parseIcon(badSVG), {'message': 'The SVG has no valid viewBox'});
    }
});


test('parseIcon, background', () => {
    // The fill of the first shape, a rect that fills the view box (rounded or not)
    assert.deepEqual(parseIcon(svg('<rect width="10" height="10" rx="2" fill="#005090"/><circle r="1"/>')).background, [0, 80, 144]);
    assert.deepEqual(parseIcon(svg('<rect x="-5" y="5" width="10" height="20" fill="#e49a62"/>', '-5 5 10 20')).background, [228, 154, 98]);
    assert.equal(parseIcon(svg('<rect width="10" height="10" fill="none" stroke="#005090"/>')).background, null);

    // Otherwise, none
    assert.equal(parseIcon(svg('')).background, null);
    assert.equal(parseIcon(svg('<circle r="1"/><rect width="10" height="10" fill="#005090"/>')).background, null);
    assert.equal(parseIcon(svg('<rect width="10" height="9" fill="#005090"/>')).background, null);
    assert.equal(parseIcon(svg('<rect x="1" width="10" height="10" fill="#005090"/>')).background, null);
});


test('parseIcon, unsupported element', () => {
    assert.throws(() => parseIcon(svg('<g><rect width="1" height="1"/></g>')), {'message': 'Unsupported element <g>'});
});


test('parseIcon, unsupported attribute', () => {
    assert.throws(
        () => parseIcon(svg('<circle r="1" opacity="0.5"/>')),
        {'message': 'Unsupported attribute "opacity" of <circle>'}
    );
    assert.throws(() => parseIcon(svg('<path points="1 1"/>')), {'message': 'Unsupported attribute "points" of <path>'});
});


test('parseIcon, paint', () => {
    const [shape1, shape2, shape3] = parseIcon(svg(
        '<circle r="1"/>' +
            "<circle r='1' fill='none' stroke='#abc'/>" +
            '<circle r="1" fill="#0080FF" stroke="#000000" stroke-width="2.5" stroke-linejoin="round"/>'
    )).shapes;
    assert.deepEqual([shape1.fill, shape1.stroke, shape1.strokeWidth], [[0, 0, 0], null, 1]);
    assert.deepEqual([shape2.fill, shape2.stroke, shape2.strokeWidth], [null, [170, 187, 204], 1]);
    assert.deepEqual([shape3.fill, shape3.stroke, shape3.strokeWidth], [[0, 128, 255], [0, 0, 0], 2.5]);
});


test('parseIcon, unsupported color', () => {
    assert.throws(() => parseIcon(svg('<circle r="1" fill="red"/>')), {'message': 'Unsupported color "red"'});
    assert.throws(() => parseIcon(svg('<circle r="1" stroke="#12345"/>')), {'message': 'Unsupported color "#12345"'});
});


test('parseIcon, invalid number', () => {
    assert.throws(() => parseIcon(svg('<circle r=""/>')), {'message': 'Invalid number ""'});
    assert.throws(() => parseIcon(svg('<circle r="3px"/>')), {'message': 'Invalid number "3px"'});
    assert.throws(
        () => parseIcon(svg('<circle r="1" stroke="#000000" stroke-width="wide"/>')),
        {'message': 'Invalid number "wide"'}
    );
});


test('parseIcon, stroke joins and caps', () => {
    assert.throws(
        () => parseIcon(svg('<polygon points="0 0 1 1 0 1" stroke="#000000" stroke-linejoin="miter"/>')),
        {'message': 'Unsupported stroke-linejoin "miter" - strokes have round joins'}
    );
    assert.throws(
        () => parseIcon(svg('<polyline points="0 0 1 1" stroke="#000000"/>')),
        {'message': 'Unsupported stroke-linecap "butt" on an open path - strokes have round caps'}
    );
    assert.throws(
        () => parseIcon(svg('<path d="M0 0 L1 1 Z M2 2 L3 3" stroke="#000000" stroke-linecap="square"/>')),
        {'message': 'Unsupported stroke-linecap "square" on an open path - strokes have round caps'}
    );

    // A closed path's caps don't matter, and an open path's must be round
    assert.equal(parseIcon(svg('<path d="M0 0 L1 1 Z" stroke="#000000" stroke-linecap="square"/>')).shapes.length, 1);
    assert.equal(parseIcon(svg('<polyline points="0 0 1 1" stroke="#000000" stroke-linecap="round"/>')).shapes.length, 1);

    // An unstroked shape's joins and caps don't matter
    assert.equal(parseIcon(svg('<polyline points="0 0 1 1" stroke-linejoin="miter"/>')).shapes.length, 1);
});


test('parseIcon, rect', () => {
    assert.deepEqual(subpaths('<rect/>'), [{'points': [[0, 0], [0, 0], [0, 0], [0, 0]], 'closed': true}]);
    assert.deepEqual(
        subpaths('<rect x="1" y="2" width="3" height="4" rx="2" ry="0"/>'),
        [{'points': [[1, 2], [4, 2], [4, 6], [1, 6]], 'closed': true}]
    );

    // Rounded corners - rx and ry default to each other, each at most half the size
    const corners = (rectSubpaths) => {
        const [{points}] = rectSubpaths;
        return [points[0], points[32], points[33], points[65], points[66], points[98], points[99], points[131]];
    };
    assert.deepEqual(
        corners(subpaths('<rect x="1" y="2" width="8" height="6" rx="2"/>')),
        [[7, 2], [9, 4], [9, 6], [7, 8], [3, 8], [1, 6], [1, 4], [3, 2]]
    );
    assert.deepEqual(
        corners(subpaths('<rect width="8" height="6" ry="1"/>')),
        [[7, 0], [8, 1], [8, 5], [7, 6], [1, 6], [0, 5], [0, 1], [1, 0]]
    );
    assert.deepEqual(
        corners(subpaths('<rect width="8" height="6" rx="9" ry="1"/>')),
        [[4, 0], [8, 1], [8, 5], [4, 6], [4, 6], [0, 5], [0, 1], [4, 0]]
    );
    assert.equal(subpaths('<rect width="8" height="6" rx="2"/>')[0].points.length, 132);
});


test('parseIcon, circle and ellipse', () => {
    const [circle] = subpaths('<circle cx="5" cy="4" r="2"/>');
    assert.equal(circle.closed, true);
    assert.equal(circle.points.length, 128);
    assert.deepEqual([circle.points[31], circle.points[63], circle.points[95], circle.points[127]], [[5, 6], [3, 4], [5, 2], [7, 4]]);
    const [ellipse] = subpaths('<ellipse cx="5" cy="4" rx="3" ry="1"/>');
    assert.deepEqual([ellipse.points[31], ellipse.points[63], ellipse.points[95], ellipse.points[127]], [[5, 5], [2, 4], [5, 3], [8, 4]]);
});


test('parseIcon, polygon and polyline', () => {
    assert.deepEqual(subpaths('<polygon points="1,2 3,4 5 6 7"/>'), [{'points': [[1, 2], [3, 4], [5, 6]], 'closed': true}]);
    assert.deepEqual(subpaths('<polyline points="1 2 3 4"/>'), [{'points': [[1, 2], [3, 4]], 'closed': false}]);
    assert.deepEqual(subpaths('<polygon points=""/>'), []);
    assert.deepEqual(subpaths('<polyline/>'), []);
});


test('parseIcon, path', () => {
    assert.deepEqual(subpaths('<path/>'), []);
    assert.deepEqual(subpaths('<path d=""/>'), []);
    assert.deepEqual(
        subpaths('<path d="M1 1 L2 2 3 3 H5 V6 Z m1 1 l1 0 1 1 h-2 v-1 z L9 9 M-1-1.5 .5e1 2E-1"/>'),
        [
            {'points': [[1, 1], [2, 2], [3, 3], [5, 3], [5, 6]], 'closed': true},
            {'points': [[2, 2], [3, 2], [4, 3], [2, 3], [2, 2]], 'closed': true},
            {'points': [[2, 2], [9, 9]], 'closed': false},
            {'points': [[-1, -1.5], [5, 0.2]], 'closed': false}
        ]
    );
    assert.deepEqual(subpaths('<path d="Z M1 1 Z Z"/>'), [{'points': [[1, 1]], 'closed': true}]);
});


test('parseIcon, path errors', () => {
    assert.throws(() => parseIcon(svg('<path d="1 1"/>')), {'message': 'Path data must begin with a command'});
    assert.throws(() => parseIcon(svg('<path d="M1 1 Z 2 2"/>')), {'message': 'Path data must begin with a command'});
    assert.throws(() => parseIcon(svg('<path d="M1"/>')), {'message': 'Missing path data argument of "M"'});
    assert.throws(() => parseIcon(svg('<path d="M1 1 L2 Z"/>')), {'message': 'Missing path data argument of "L"'});
    assert.throws(() => parseIcon(svg('<path d="M1 1 C2 2 3 3 4 4"/>')), {'message': 'Unsupported path command "C"'});
});


test('parseIcon, path arcs', () => {
    // A quarter circle each way, from (5, 0) to (10, 5) - the points between are on the circle
    const onCircle = (points, cx, cy, radius) => points.every(([px, py]) => Math.abs(Math.hypot(px - cx, py - cy) - radius) < 0.2);
    const [clockwise] = subpaths('<path d="M5 0 A5 5 0 0 1 10 5"/>');
    assert.deepEqual([clockwise.points[0], clockwise.points.at(-1), clockwise.points.length], [[5, 0], [10, 5], 33]);
    assert.ok(onCircle(clockwise.points, 5, 5, 5));
    const [counter] = subpaths('<path d="M5 0 a5 5 0 0 0 5 5"/>');
    assert.deepEqual([counter.points[0], counter.points.at(-1), counter.points.length], [[5, 0], [10, 5], 33]);
    assert.ok(onCircle(counter.points, 10, 0, 5));

    // The large arcs - three quarters of each circle
    const [largeClockwise] = subpaths('<path d="M5 0 A5 5 0 1 1 10 5"/>');
    assert.equal(largeClockwise.points.length, 97);
    assert.ok(onCircle(largeClockwise.points, 10, 0, 5));
    const [largeCounter] = subpaths('<path d="M5 0 A5 5 0 1 0 10 5"/>');
    assert.equal(largeCounter.points.length, 97);
    assert.ok(onCircle(largeCounter.points, 5, 5, 5));

    // A radius too small is scaled up - a half circle; a rotated ellipse
    const [half] = subpaths('<path d="M0 5 A1 1 0 0 1 10 5"/>');
    assert.equal(half.points.length, 65);
    assert.ok(onCircle(half.points, 5, 5, 5));
    assert.ok(half.points.every(([, py]) => py <= 5));
    const [rotated] = subpaths('<path d="M0 0 A4 2 45 0 1 4 4"/>');
    assert.deepEqual([rotated.points[0], rotated.points.at(-1)], [[0, 0], [4, 4]]);

    // A zero radius or a zero length arc is a line
    assert.deepEqual(subpaths('<path d="M1 1 A0 5 0 0 1 4 4 A5 0 0 0 1 6 6 A5 5 0 0 1 6 6"/>'), [
        {'points': [[1, 1], [4, 4], [6, 6], [6, 6]], 'closed': false}
    ]);
});


test('renderIcon', () => {
    // A white square with a black square in its center
    const icon = svg('<rect x="1" y="1" width="8" height="8" fill="#ffffff"/><rect x="4" y="4" width="2" height="2"/>');
    const get = render(icon);
    assert.deepEqual([get(0, 0), get(1, 1), get(8, 8), get(9, 9)], [transparent, white, white, transparent]);
    assert.deepEqual([get(4, 4), get(5, 5), get(3, 3), get(6, 6)], [black, black, white, white]);

    // Over a background
    assert.deepEqual(render(icon, 10, 10, [0, 0, 255])(0, 0), [0, 0, 255, 255]);

    // Larger, and smaller in the center
    const getLarge = render(icon, 20);
    assert.deepEqual([getLarge(1, 1), getLarge(2, 2), getLarge(9, 9), getLarge(12, 12)], [transparent, white, black, white]);
    const getCenter = render(icon, 20, 10);
    assert.deepEqual([getCenter(5, 5), getCenter(6, 6), getCenter(10, 10), getCenter(15, 15)], [transparent, white, black, transparent]);
});


test('renderIcon, antialiasing', () => {
    // Half a pixel covered
    const get = render(svg('<rect x="0.5" width="1" height="1" fill="#ffffff"/>'));
    assert.deepEqual([get(0, 0), get(1, 0), get(2, 0)], [[255, 255, 255, 128], [255, 255, 255, 128], transparent]);

    // A 45-degree edge - half of each pixel it crosses
    const getDiagonal = render(svg('<polygon points="0 0 10 0 10 10" fill="#ffffff"/>'));
    assert.deepEqual([getDiagonal(5, 5), getDiagonal(6, 5), getDiagonal(4, 5)], [[255, 255, 255, 128], white, transparent]);

    // Colors blend by coverage
    const getBlend = render(svg('<rect width="10" height="10" fill="#ffffff"/><rect width="0.5" height="1"/>'));
    assert.deepEqual(getBlend(0, 0), [128, 128, 128, 255]);
});


test('renderIcon, non-square view box', () => {
    // A wide view box is centered vertically - 5 pixels tall, from 2.5 to 7.5
    const halfWhite = [255, 255, 255, 128];
    const get = render(svg('<rect width="20" height="10" fill="#ffffff"/>', '0 0 20 10'));
    assert.deepEqual([get(0, 1), get(0, 2), get(0, 3), get(9, 6), get(9, 7), get(9, 8)], [
        transparent, halfWhite, white, white, halfWhite, transparent
    ]);
    const getOffset = render(svg('<rect x="10" y="10" width="10" height="10" fill="#ffffff"/>', '10 10 10 10'));
    assert.deepEqual([getOffset(0, 0), getOffset(9, 9)], [white, white]);
});


test('renderIcon, nonzero fill', () => {
    // A square with a square hole - the inner square's winding is the outer's reversed
    const get = render(svg('<path d="M0 0 H10 V10 H0 Z M3 3 V7 H7 V3 Z" fill="#ffffff"/>'));
    assert.deepEqual([get(1, 1), get(5, 5), get(8, 8)], [white, transparent, white]);

    // The same winding fills the inner square
    const getSame = render(svg('<path d="M0 0 H10 V10 H0 Z M3 3 H7 V7 H3 Z" fill="#ffffff"/>'));
    assert.deepEqual([getSame(1, 1), getSame(5, 5)], [white, white]);

    // A shape outside the image
    const getOutside = render(svg('<rect x="-5" y="-5" width="30" height="8" fill="#ffffff"/><rect x="20" y="5" width="5" height="5"/>'));
    assert.deepEqual([getOutside(0, 0), getOutside(9, 2), getOutside(9, 3), getOutside(9, 9)], [white, white, transparent, transparent]);
});


test('renderIcon, stroke', () => {
    // An unfilled square's outline - its outer corners are round, a quarter of a circle covering 78.5% of a pixel
    const get = render(svg('<rect x="2" y="2" width="6" height="6" fill="none" stroke="#ffffff" stroke-width="2"/>'));
    assert.deepEqual([get(1, 1), get(1, 5), get(2, 5), get(3, 5), get(5, 5)], [
        [255, 255, 255, 207], white, white, transparent, transparent
    ]);

    // Round caps on an open polyline - a quarter of a circle in each pixel beyond its ends, beside the line - and a dot
    const quarterWhite = [255, 255, 255, 207];
    const getLine = render(svg(
        '<polyline points="3 5 7 5" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>' +
            '<polyline points="5 1" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>'
    ));
    assert.deepEqual([getLine(5, 4), getLine(5, 5), getLine(2, 5), getLine(7, 5), getLine(1, 5), getLine(5, 3)], [
        white, white, quarterWhite, quarterWhite, transparent, transparent
    ]);
    assert.deepEqual([getLine(4, 0), getLine(5, 1), getLine(3, 1)], [quarterWhite, quarterWhite, transparent]);

    // A zero stroke width draws no stroke
    assert.deepEqual(render(svg('<rect width="5" height="5" fill="none" stroke="#ffffff" stroke-width="0"/>'))(0, 0), transparent);

    // A stroke at the image's edge
    const getEdge = render(svg('<rect width="10" height="10" fill="none" stroke="#ffffff" stroke-width="2"/>'));
    assert.deepEqual([getEdge(0, 0), getEdge(9, 9), getEdge(5, 5)], [white, white, transparent]);
});


test('encodePNG', () => {
    const pixels = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
    const png = encodePNG(pixels, 2);
    assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const chunks = pngChunks(png);
    assert.deepEqual(chunks.map(({type}) => type), ['IHDR', 'IDAT', 'IEND']);
    assert.deepEqual([...chunks[0].data], [0, 0, 0, 2, 0, 0, 0, 2, 8, 6, 0, 0, 0]);
    assert.deepEqual([...inflateSync(chunks[1].data)], [0, 1, 2, 3, 4, 5, 6, 7, 8, 0, 9, 10, 11, 12, 13, 14, 15, 16]);
    assert.equal(chunks[2].data.length, 0);

    // The CRCs - the IEND chunk's is fixed
    assert.equal(chunks[0].crc, 0x72b60d24);
    assert.equal(chunks[2].crc, 0xae426082);
});


test('parseRender', () => {
    assert.deepEqual(parseRender('favicon-32:32:32:transparent'), {'name': 'favicon-32', 'size': 32, 'iconSize': 32, 'background': null});
    assert.deepEqual(parseRender('icon.maskable_512:512:410:%23005090'), {
        'name': 'icon.maskable_512', 'size': 512, 'iconSize': 410, 'background': [0, 80, 144]
    });
    assert.deepEqual(parseRender('icon:2:1:#FfFfFf').background, [255, 255, 255]);
    assert.deepEqual(parseRender('icon:2:1:000000').background, [0, 0, 0]);
    assert.equal(parseRender('icon:2:1:icon').background, 'icon');
});


test('parseRender, invalid', () => {
    const badRenders = ['icon', 'icon:32:32', 'icon:32:32:white', 'icon:32:32:#fff', 'icon/x:32:32:transparent', 'icon:-1:1:transparent'];
    for (const render_ of badRenders) {
        assert.throws(() => parseRender(render_), {'message': `Invalid render "${render_}" - name:size:iconSize:background`});
    }
    for (const render_ of ['icon:32:0:transparent', 'icon:32:33:transparent']) {
        assert.throws(() => parseRender(render_), {'message': `Invalid render "${render_}" - the icon size must be from 1 to the size`});
    }
});


test('main', () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'testIcons-'));
    try {
        const svgPath = join(tempDir, 'icon.svg');
        writeFileSync(svgPath, svg('<rect width="10" height="10" rx="2" fill="#005090"/>'));
        assert.deepEqual(
            main([svgPath, tempDir, 'favicon-32:32:32:transparent', 'apple-touch-icon:180:180:005090']),
            [join(tempDir, 'favicon-32.png'), join(tempDir, 'apple-touch-icon.png')]
        );
        const pngSize = (name) => [...pngChunks(readFileSync(join(tempDir, name)))[0].data.subarray(0, 8)];
        assert.deepEqual(pngSize('favicon-32.png'), [0, 0, 0, 32, 0, 0, 0, 32]);
        assert.deepEqual(pngSize('apple-touch-icon.png'), [0, 0, 0, 180, 0, 0, 0, 180]);

        // A bad render writes nothing
        assert.throws(() => main([svgPath, tempDir, 'bad:1:1:transparent', 'worse']), {
            'message': 'Invalid render "worse" - name:size:iconSize:background'
        });
        assert.throws(() => main([svgPath, tempDir, 'bad:1:1:transparent', 'x:1:2:transparent']), {
            'message': 'Invalid render "x:1:2:transparent" - the icon size must be from 1 to the size'
        });
        assert.throws(() => readFileSync(join(tempDir, 'bad.png')), {'code': 'ENOENT'});

        // The icon's background color
        assert.deepEqual(main([svgPath, tempDir, 'icon-background:1:1:icon']), [join(tempDir, 'icon-background.png')]);
        const [, idat] = pngChunks(readFileSync(join(tempDir, 'icon-background.png')));
        assert.deepEqual([...inflateSync(idat.data)], [0, 0, 80, 144, 255]);

        // An icon with no background color
        const noBackgroundPath = join(tempDir, 'noBackground.svg');
        writeFileSync(noBackgroundPath, svg('<circle cx="5" cy="5" r="5" fill="#005090"/>'));
        assert.throws(() => main([noBackgroundPath, tempDir, 'no-background:1:1:transparent', 'no-background-2:1:1:icon']), {
            'message': 'The icon has no background color - its first shape must be a rect that fills the view box'
        });
        assert.throws(() => readFileSync(join(tempDir, 'no-background.png')), {'code': 'ENOENT'});
    } finally {
        rmSync(tempDir, {'recursive': true});
    }
});


test('main, usage', () => {
    assert.throws(() => main(['icon.svg', 'static']), {
        'message': 'usage: node icons.js <icon.svg> <outDir> <name>:<size>:<iconSize>:<background> ...'
    });
});


test('command line', () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'testIcons-'));
    try {
        const svgPath = join(tempDir, 'icon.svg');
        const iconsPath = join(import.meta.dirname, '..', 'icons.js');
        writeFileSync(svgPath, svg('<circle cx="5" cy="5" r="5" fill="#005090"/>'));
        const result = spawnSync(process.execPath, [iconsPath, svgPath, tempDir, 'icon:16:16:transparent'], {'encoding': 'utf8'});
        assert.deepEqual([result.status, result.stdout, result.stderr], [0, `${join(tempDir, 'icon.png')}\n`, '']);

        const resultError = spawnSync(process.execPath, [iconsPath, svgPath, tempDir], {'encoding': 'utf8'});
        assert.deepEqual([resultError.status, resultError.stdout, resultError.stderr], [
            1, '', 'icons.js: error: usage: node icons.js <icon.svg> <outDir> <name>:<size>:<iconSize>:<background> ...\n'
        ]);
    } finally {
        rmSync(tempDir, {'recursive': true});
    }
});
