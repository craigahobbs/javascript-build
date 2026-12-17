// Licensed under the MIT License
// https://github.com/craigahobbs/javascript-build/blob/main/LICENSE

// javascript-build's icon renderer - render an SVG icon into PNG files, with no dependencies, on any platform with Node.
//
//     node icons.js <icon.svg> <outDir> <name>:<size>:<iconSize>:<background> ...
//
// Each render is a size x size PNG, <outDir>/<name>.png, with the icon drawn iconSize x iconSize in its center over the
// background - "transparent", "icon" (the icon's background color - the fill of its first shape, a rect that fills the
// view box), or a hex color ("005090", "#005090", or "%23005090").
//
// The SVG subset: the elements rect (x, y, width, height, rx, ry), circle (cx, cy, r), ellipse (cx, cy, rx, ry),
// polygon and polyline (points), and path (d - the commands M, L, H, V, A, and Z, absolute and relative), each with
// fill and stroke (a hex color or "none") and stroke-width, drawn in document order - the fill (the nonzero rule), then
// the stroke. Strokes have round joins, and an open stroked subpath must have round caps (stroke-linecap="round").
// Anything else is an error, rather than an icon drawn wrong.

import {crc32, deflateSync} from 'node:zlib';
import {readFileSync, writeFileSync} from 'node:fs';
import {Buffer} from 'node:buffer';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import process from 'node:process';


// Antialiasing - samples per pixel in each direction, each row of samples staggered, so that no row or column of samples
// lines up with a straight edge, and no two samples line up with a 45-degree edge
const SAMPLES = 4;
const STAGGER = [-0.375, 0.125, -0.125, 0.375];

// The elements that draw nothing, and the attributes of the elements that draw a shape
const ignoredElements = new Set(['svg', 'title', 'desc']);
const shapeAttributes = {
    'rect': ['x', 'y', 'width', 'height', 'rx', 'ry'],
    'circle': ['cx', 'cy', 'r'],
    'ellipse': ['cx', 'cy', 'rx', 'ry'],
    'polygon': ['points'],
    'polyline': ['points'],
    'path': ['d']
};
const paintAttributes = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin'];

// A number in an attribute, a points list, or path data
const numberRegex = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g;


// Parse an SVG icon - its view box ([x, y, width, height]), its background color (the fill of its first shape, if it's a
// rect that fills the view box - [r, g, b], or null), and its shapes, each with its subpaths (points and a closed flag),
// fill and stroke colors ([r, g, b], or null for none), and stroke width
export function parseIcon(svg) {
    const viewBoxMatch = svg.match(/<svg\b[^>]*\bviewBox\s*=\s*["']([^"']*)["']/);
    const viewBox = viewBoxMatch === null ? [] : (viewBoxMatch[1].match(numberRegex) ?? []).map(Number);
    if (viewBox.length !== 4 || viewBox[2] <= 0 || viewBox[3] <= 0) {
        throw new Error('The SVG has no valid viewBox');
    }

    const shapes = [];
    let background = null;
    const markup = svg.replace(/<!--[\s\S]*?-->|<\?[\s\S]*?\?>/g, '');
    for (const [, tag, attrText] of markup.matchAll(/<([A-Za-z][\w:-]*)\b([^>]*)>/g)) {
        if (ignoredElements.has(tag)) {
            continue;
        }
        if (!(tag in shapeAttributes)) {
            throw new Error(`Unsupported element <${tag}>`);
        }
        const attrs = parseAttributes(tag, attrText);
        const shape = {
            'fill': parseColor(attrs.fill ?? '#000000'),
            'stroke': parseColor(attrs.stroke ?? 'none'),
            'strokeWidth': 'stroke-width' in attrs ? parseNumber(attrs['stroke-width']) : 1,
            'subpaths': shapeSubpaths(tag, attrs)
        };
        if (shape.stroke !== null) {
            const lineJoin = attrs['stroke-linejoin'] ?? 'round';
            if (lineJoin !== 'round') {
                throw new Error(`Unsupported stroke-linejoin "${lineJoin}" - strokes have round joins`);
            }
            const lineCap = attrs['stroke-linecap'] ?? 'butt';
            if (lineCap !== 'round' && shape.subpaths.some((subpath) => !subpath.closed)) {
                throw new Error(`Unsupported stroke-linecap "${lineCap}" on an open path - strokes have round caps`);
            }
        }
        if (shapes.length === 0 && tag === 'rect') {
            const rectBox = ['x', 'y', 'width', 'height'].map((name) => (name in attrs ? parseNumber(attrs[name]) : 0));
            if (rectBox.every((value, ix) => value === viewBox[ix])) {
                background = shape.fill;
            }
        }
        shapes.push(shape);
    }
    return {viewBox, background, shapes};
}


// Parse an element's attributes - an attribute the element can't have is an error
function parseAttributes(tag, attrText) {
    const allowed = new Set([...shapeAttributes[tag], ...paintAttributes]);
    const attrs = {};
    for (const [, name, doubleQuoted, singleQuoted] of attrText.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
        if (!allowed.has(name)) {
            throw new Error(`Unsupported attribute "${name}" of <${tag}>`);
        }
        attrs[name] = doubleQuoted ?? singleQuoted;
    }
    return attrs;
}


// Parse a color - a hex color ([r, g, b]), or "none" (null)
function parseColor(value) {
    if (value === 'none') {
        return null;
    }
    const match = value.match(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
    if (match === null) {
        throw new Error(`Unsupported color "${value}"`);
    }
    const hex = match[1].length === 3 ? match[1].replace(/./g, '$&$&') : match[1];
    return [0, 2, 4].map((ix) => parseInt(hex.slice(ix, ix + 2), 16));
}


// Parse a number
function parseNumber(value) {
    const number = Number(value);
    if (value.trim() === '' || !Number.isFinite(number)) {
        throw new Error(`Invalid number "${value}"`);
    }
    return number;
}


// The subpaths of an element's shape
function shapeSubpaths(tag, attrs) {
    const num = (name) => (name in attrs ? parseNumber(attrs[name]) : 0);
    if (tag === 'rect') {
        const [left, top, width, height] = [num('x'), num('y'), num('width'), num('height')];
        const radiusX = Math.min('rx' in attrs ? num('rx') : num('ry'), width / 2);
        const radiusY = Math.min('ry' in attrs ? num('ry') : num('rx'), height / 2);
        const [right, bottom] = [left + width, top + height];
        if (radiusX <= 0 || radiusY <= 0) {
            return [{'points': [[left, top], [right, top], [right, bottom], [left, bottom]], 'closed': true}];
        }
        return [{'closed': true, 'points': [
            ...ellipsePoints(right - radiusX, top + radiusY, radiusX, radiusY, -0.5, 0),
            ...ellipsePoints(right - radiusX, bottom - radiusY, radiusX, radiusY, 0, 0.5),
            ...ellipsePoints(left + radiusX, bottom - radiusY, radiusX, radiusY, 0.5, 1),
            ...ellipsePoints(left + radiusX, top + radiusY, radiusX, radiusY, 1, 1.5)
        ]}];
    } else if (tag === 'circle' || tag === 'ellipse') {
        const [radiusX, radiusY] = tag === 'circle' ? [num('r'), num('r')] : [num('rx'), num('ry')];
        return [{'points': ellipsePoints(num('cx'), num('cy'), radiusX, radiusY, 0, 2).slice(1), 'closed': true}];
    } else if (tag === 'path') {
        return parsePath(attrs.d ?? '');
    }

    // polygon or polyline
    const coords = (attrs.points ?? '').match(numberRegex) ?? [];
    const points = [];
    for (let ix = 0; ix + 1 < coords.length; ix += 2) {
        points.push([Number(coords[ix]), Number(coords[ix + 1])]);
    }
    return points.length === 0 ? [] : [{points, 'closed': tag === 'polygon'}];
}


// The points of an elliptical arc, from the angle start to the angle end (in half turns)
function ellipsePoints(cx, cy, radiusX, radiusY, start, end) {
    const steps = Math.ceil((end - start) * 64);
    const points = [];
    for (let step = 0; step <= steps; step++) {
        const angle = Math.PI * (start + (end - start) * step / steps);
        points.push([cx + radiusX * Math.cos(angle), cy + radiusY * Math.sin(angle)]);
    }
    return points;
}


// Parse path data into subpaths, the arcs flattened into line segments
function parsePath(pathData) {
    const tokens = pathData.match(/[A-Za-z]|[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) ?? [];
    const subpaths = [];
    let subpath = null;
    let [curX, curY, startX, startY] = [0, 0, 0, 0];
    let command = null;
    let ix = 0;
    const isCommand = (token) => /^[A-Za-z]$/.test(token);
    const next = () => {
        if (ix >= tokens.length || isCommand(tokens[ix])) {
            throw new Error(`Missing path data argument of "${command}"`);
        }
        return Number(tokens[ix++]);
    };
    const lineTo = (toX, toY) => {
        if (subpath === null) {
            subpath = {'points': [[curX, curY]], 'closed': false};
            subpaths.push(subpath);
        }
        [curX, curY] = [toX, toY];
        subpath.points.push([curX, curY]);
    };
    while (ix < tokens.length) {
        if (isCommand(tokens[ix])) {
            command = tokens[ix++];
        } else if (command === null) {
            throw new Error('Path data must begin with a command');
        }
        const relX = command === command.toLowerCase() ? curX : 0;
        const relY = command === command.toLowerCase() ? curY : 0;
        switch (command.toUpperCase()) {
        case 'M':
            [curX, curY] = [relX + next(), relY + next()];
            [startX, startY] = [curX, curY];
            subpath = {'points': [[curX, curY]], 'closed': false};
            subpaths.push(subpath);
            command = command === 'm' ? 'l' : 'L';
            break;
        case 'L':
            lineTo(relX + next(), relY + next());
            break;
        case 'H':
            lineTo(relX + next(), curY);
            break;
        case 'V':
            lineTo(curX, relY + next());
            break;
        case 'A': {
            const [radiusX, radiusY, rotation, largeArc, sweep] = [next(), next(), next(), next(), next()];
            const [endX, endY] = [relX + next(), relY + next()];
            for (const [px, py] of arcPoints(curX, curY, radiusX, radiusY, rotation, largeArc !== 0, sweep !== 0, endX, endY)) {
                lineTo(px, py);
            }
            break;
        }
        case 'Z':
            if (subpath !== null) {
                subpath.closed = true;
            }
            [curX, curY] = [startX, startY];
            subpath = null;
            command = null;
            break;
        default:
            throw new Error(`Unsupported path command "${command}"`);
        }
    }
    return subpaths;
}


// The points of an arc after its start point - the SVG specification's endpoint to center conversion
function arcPoints(x1, y1, radiusX, radiusY, rotation, largeArc, sweep, x2, y2) {
    if (radiusX === 0 || radiusY === 0 || (x1 === x2 && y1 === y2)) {
        return [[x2, y2]];
    }
    const phi = rotation * Math.PI / 180;
    const [cos, sin] = [Math.cos(phi), Math.sin(phi)];
    const [dx, dy] = [(x1 - x2) / 2, (y1 - y2) / 2];
    const [x1p, y1p] = [cos * dx + sin * dy, -sin * dx + cos * dy];
    const radiusScale = Math.max(1, Math.sqrt((x1p / radiusX) ** 2 + (y1p / radiusY) ** 2));
    const [rx, ry] = [Math.abs(radiusX) * radiusScale, Math.abs(radiusY) * radiusScale];
    const numerator = Math.max(0, rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p);
    const coef = (largeArc === sweep ? -1 : 1) * Math.sqrt(numerator / (rx * rx * y1p * y1p + ry * ry * x1p * x1p));
    const [cxp, cyp] = [coef * rx * y1p / ry, -coef * ry * x1p / rx];
    const [cx, cy] = [cos * cxp - sin * cyp + (x1 + x2) / 2, sin * cxp + cos * cyp + (y1 + y2) / 2];
    const theta = Math.atan2((y1p - cyp) / ry, (x1p - cxp) / rx);
    let delta = Math.atan2((-y1p - cyp) / ry, (-x1p - cxp) / rx) - theta;
    if (sweep && delta < 0) {
        delta += 2 * Math.PI;
    } else if (!sweep && delta > 0) {
        delta -= 2 * Math.PI;
    }
    const steps = Math.max(2, Math.ceil(Math.abs(delta) / (Math.PI / 64)));
    const points = [];
    for (let step = 1; step < steps; step++) {
        const angle = theta + delta * step / steps;
        const [px, py] = [rx * Math.cos(angle), ry * Math.sin(angle)];
        points.push([cos * px - sin * py + cx, sin * px + cos * py + cy]);
    }
    points.push([x2, y2]);
    return points;
}


// Render an icon into size x size RGBA pixels - the icon iconSize x iconSize in the center, over the background ([r, g, b],
// or null for transparent)
export function renderIcon(icon, size, iconSize, background) {
    // The sample grid, and the view box's transform to it
    const [vx, vy, vw, vh] = icon.viewBox;
    const grid = size * SAMPLES;
    const scale = iconSize * SAMPLES / Math.max(vw, vh);
    const [offsetX, offsetY] = [(grid - vw * scale) / 2 - vx * scale, (grid - vh * scale) / 2 - vy * scale];

    // Paint each shape's fill and stroke into the sample grid - each sample's color index (0 is the background)
    const colors = [background === null ? [0, 0, 0, 0] : [...background, 255]];
    const samples = new Uint16Array(grid * grid);
    for (const shape of icon.shapes) {
        const subpaths = shape.subpaths.map(({points, closed}) => ({
            'points': points.map(([px, py]) => [px * scale + offsetX, py * scale + offsetY]),
            closed
        }));
        if (shape.fill !== null) {
            colors.push([...shape.fill, 255]);
            fillSubpaths(samples, grid, subpaths, colors.length - 1);
        }
        if (shape.stroke !== null && shape.strokeWidth > 0) {
            colors.push([...shape.stroke, 255]);
            strokeSubpaths(samples, grid, subpaths, shape.strokeWidth * scale / 2, colors.length - 1);
        }
    }

    // Average each pixel's samples
    const pixels = Buffer.alloc(size * size * 4);
    for (let py = 0; py < size; py++) {
        for (let px = 0; px < size; px++) {
            let [red, green, blue, alpha] = [0, 0, 0, 0];
            for (let sy = 0; sy < SAMPLES; sy++) {
                for (let sx = 0; sx < SAMPLES; sx++) {
                    const color = colors[samples[(py * SAMPLES + sy) * grid + px * SAMPLES + sx]];
                    red += color[0] * color[3];
                    green += color[1] * color[3];
                    blue += color[2] * color[3];
                    alpha += color[3];
                }
            }
            const offset = (py * size + px) * 4;
            if (alpha !== 0) {
                pixels[offset] = Math.round(red / alpha);
                pixels[offset + 1] = Math.round(green / alpha);
                pixels[offset + 2] = Math.round(blue / alpha);
                pixels[offset + 3] = Math.round(alpha / (SAMPLES * SAMPLES));
            }
        }
    }
    return pixels;
}


// Fill subpaths into the sample grid (the nonzero rule), a row of samples at a time
function fillSubpaths(samples, grid, subpaths, colorIndex) {
    const edges = [];
    for (const {points} of subpaths) {
        for (let ix = 0; ix < points.length; ix++) {
            const [[ax, ay], [bx, by]] = [points[ix], points[(ix + 1) % points.length]];
            if (ay < by) {
                edges.push([ax, ay, bx, by, 1]);
            } else if (ay > by) {
                edges.push([bx, by, ax, ay, -1]);
            }
        }
    }
    for (let row = 0; row < grid; row++) {
        const sampleX = 0.5 + STAGGER[row % SAMPLES];
        const sampleY = row + 0.5;
        const crossings = [];
        for (const [ax, ay, bx, by, winding] of edges) {
            if (ay <= sampleY && sampleY < by) {
                crossings.push([ax + (sampleY - ay) * (bx - ax) / (by - ay), winding]);
            }
        }
        crossings.sort((crossA, crossB) => crossA[0] - crossB[0]);
        let winding = 0;
        for (let ix = 0; ix < crossings.length - 1; ix++) {
            winding += crossings[ix][1];
            if (winding !== 0) {
                const start = Math.min(grid, Math.max(0, Math.ceil(crossings[ix][0] - sampleX)));
                const end = Math.min(grid, Math.max(start, Math.ceil(crossings[ix + 1][0] - sampleX)));
                samples.fill(colorIndex, row * grid + start, row * grid + end);
            }
        }
    }
}


// Stroke subpaths into the sample grid - each sample within the half width of a segment (round joins and caps)
function strokeSubpaths(samples, grid, subpaths, halfWidth, colorIndex) {
    for (const {points, closed} of subpaths) {
        const segmentCount = Math.max(1, closed ? points.length : points.length - 1);
        for (let ix = 0; ix < segmentCount; ix++) {
            const [ax, ay] = points[ix];
            const [bx, by] = points[(ix + 1) % points.length];
            const [dx, dy] = [bx - ax, by - ay];
            const lengthSquared = dx * dx + dy * dy;
            const rowStart = Math.max(0, Math.floor(Math.min(ay, by) - halfWidth));
            const rowEnd = Math.min(grid - 1, Math.ceil(Math.max(ay, by) + halfWidth));
            const colStart = Math.max(0, Math.floor(Math.min(ax, bx) - halfWidth));
            const colEnd = Math.min(grid - 1, Math.ceil(Math.max(ax, bx) + halfWidth));
            for (let row = rowStart; row <= rowEnd; row++) {
                const sampleX = 0.5 + STAGGER[row % SAMPLES];
                for (let col = colStart; col <= colEnd; col++) {
                    const [px, py] = [col + sampleX - ax, row + 0.5 - ay];
                    const along = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, (px * dx + py * dy) / lengthSquared));
                    if ((px - along * dx) ** 2 + (py - along * dy) ** 2 <= halfWidth * halfWidth) {
                        samples[row * grid + col] = colorIndex;
                    }
                }
            }
        }
    }
}


// Encode size x size RGBA pixels as a PNG
export function encodePNG(pixels, size) {
    const chunk = (type, data) => {
        const typeData = Buffer.concat([Buffer.from(type, 'latin1'), data]);
        const chunkData = Buffer.alloc(typeData.length + 8);
        chunkData.writeUInt32BE(data.length, 0);
        typeData.copy(chunkData, 4);
        chunkData.writeUInt32BE(crc32(typeData), typeData.length + 4);
        return chunkData;
    };
    const header = Buffer.alloc(13);
    header.writeUInt32BE(size, 0);
    header.writeUInt32BE(size, 4);
    header.set([8, 6, 0, 0, 0], 8);
    const rows = Buffer.alloc(size * (size * 4 + 1));
    for (let row = 0; row < size; row++) {
        pixels.copy(rows, row * (size * 4 + 1) + 1, row * size * 4, (row + 1) * size * 4);
    }
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', header),
        chunk('IDAT', deflateSync(rows, {'level': 9})),
        chunk('IEND', Buffer.alloc(0))
    ]);
}


// Parse a render - name:size:iconSize:background
export function parseRender(render) {
    const match = render.match(/^([\w.-]+):(\d+):(\d+):(?:transparent|(icon)|(?:#|%23)?([0-9a-fA-F]{6}))$/);
    if (match === null) {
        throw new Error(`Invalid render "${render}" - name:size:iconSize:background`);
    }
    const [size, iconSize] = [Number(match[2]), Number(match[3])];
    if (iconSize === 0 || iconSize > size) {
        throw new Error(`Invalid render "${render}" - the icon size must be from 1 to the size`);
    }
    let background = null;
    if (match[4] !== undefined) {
        background = 'icon';
    } else if (match[5] !== undefined) {
        background = parseColor(`#${match[5]}`);
    }
    return {'name': match[1], size, iconSize, background};
}


// The command line - render an SVG icon into PNG files, and return the files written
export function main(args) {
    if (args.length < 3) {
        throw new Error('usage: node icons.js <icon.svg> <outDir> <name>:<size>:<iconSize>:<background> ...');
    }
    const [svgPath, outDir, ...renderArgs] = args;
    const renders = renderArgs.map(parseRender);
    const icon = parseIcon(readFileSync(svgPath, 'utf8'));
    if (icon.background === null && renders.some(({background}) => background === 'icon')) {
        throw new Error('The icon has no background color - its first shape must be a rect that fills the view box');
    }
    return renders.map(({name, size, iconSize, background}) => {
        const pngPath = join(outDir, `${name}.png`);
        writeFileSync(pngPath, encodePNG(renderIcon(icon, size, iconSize, background === 'icon' ? icon.background : background), size));
        return pngPath;
    });
}


/* node:coverage disable */
if (process.argv[1] !== undefined && pathToFileURL(process.argv[1]).href === import.meta.url) {
    try {
        for (const pngPath of main(process.argv.slice(2))) {
            console.log(pngPath);
        }
    } catch ({message}) {
        console.error(`icons.js: error: ${message}`);
        process.exit(1);
    }
}
/* node:coverage enable */
