#!/usr/bin/env node
// 生成「添加到主屏幕」用的 App 图标：底座自带的图标（白色）+ 上下渐变底。零依赖。
//
//   node scripts/make-icons.mjs --glyph house-fill --from "#3d8bfd" --to "#0a5ad4" --out ./app-icons
//
// 输出 apple-touch-icon.png(180)、icon-192.png、icon-512.png、icon-maskable-512.png、icon.svg。
// 图标名与页面里 #fd-i-<名字> 一致；写错会列出相近的名字。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, a, i, all) => (a.startsWith('--') ? [...pairs, [a.slice(2), all[i + 1]]] : pairs), []));
const glyph = args.glyph || 'house-fill';
const from = args.from || '#3d8bfd';
const to = args.to || '#0a5ad4';
const out = args.out || 'app-icons';
const iconsJs = args.icons || path.join(path.dirname(fileURLToPath(import.meta.url)), '../assets/starter/icons.js');
const fail = (message) => { console.error(message); process.exit(1); };
const hex = (s) => {
  const m = /^#([0-9a-f]{6})$/i.exec(s);
  if (!m) fail(`颜色要写成 #rrggbb：${s}`);
  return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
};
const top = hex(from);
const bottom = hex(to);

// ---------- 取图标：在沙盒里执行 icons.js，截下它要插进页面的 SVG 精灵 ----------
let sprite = '';
const window = {};
vm.runInNewContext(fs.readFileSync(iconsJs, 'utf8'), {
  window,
  document: { body: { insertAdjacentHTML: (_, html) => { sprite = html; } }, addEventListener: () => {} },
});
const symbol = new RegExp(`<symbol id="fd-i-${glyph.replace(/[^\w-]/g, '')}"([^>]*)>(.*?)</symbol>`, 's').exec(sprite);
if (!symbol) {
  const stem = glyph.replace(/-fill$/, '');
  const close = window.FD.icons.filter((n) => n.includes(stem) || stem.includes(n.replace(/-fill$/, '')) || n.startsWith(stem.slice(0, 3)));
  fail(`没有图标 "${glyph}"。相近的：${close.slice(0, 12).join('、') || '无'}`);
}
const attrs = (s) => Object.fromEntries([...s.matchAll(/([\w:-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
const [, symbolAttrs, body] = symbol;

// ---------- 把图形压成折线 ----------
function pathPoints(d) {
  const tokens = d.match(/[a-z]|-?(?:\d*\.\d+|\d+\.?)(?:e-?\d+)?/gi);
  const subpaths = [];
  let i = 0;
  let cmd = '';
  let [x, y, sx, sy, cx, cy] = [0, 0, 0, 0, 0, 0];
  let prev = '';
  let current = null;
  const num = () => Number(tokens[i++]);
  const flag = () => {
    // 圆弧的两个标志位可以不带分隔符，如 "0 01 1 1"
    const t = tokens[i];
    if (t.length > 1 && /^[01]/.test(t)) { tokens[i] = t.slice(1); return Number(t[0]); }
    i += 1;
    return Number(t);
  };
  const lineTo = (nx, ny) => { current.points.push([nx, ny]); x = nx; y = ny; };
  const curve = (fn) => { for (let k = 1; k <= 24; k += 1) current.points.push(fn(k / 24)); };
  const cubic = (x1, y1, x2, y2, ex, ey) => {
    const [px, py] = [x, y];
    curve((t) => {
      const u = 1 - t;
      return [u * u * u * px + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * ex, u * u * u * py + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * ey];
    });
    x = ex; y = ey; cx = x2; cy = y2;
  };
  const quad = (x1, y1, ex, ey) => {
    const [px, py] = [x, y];
    curve((t) => { const u = 1 - t; return [u * u * px + 2 * u * t * x1 + t * t * ex, u * u * py + 2 * u * t * y1 + t * t * ey]; });
    x = ex; y = ey; cx = x1; cy = y1;
  };
  const arc = (rx, ry, rot, large, sweep, ex, ey) => {
    // SVG 规范附录 F.6.5：端点参数 → 圆心参数
    const phi = (rot * Math.PI) / 180;
    const [cos, sin] = [Math.cos(phi), Math.sin(phi)];
    const dx = (x - ex) / 2;
    const dy = (y - ey) / 2;
    const x1 = cos * dx + sin * dy;
    const y1 = -sin * dx + cos * dy;
    let [a, b] = [Math.abs(rx), Math.abs(ry)];
    const lambda = (x1 * x1) / (a * a) + (y1 * y1) / (b * b);
    if (lambda > 1) { a *= Math.sqrt(lambda); b *= Math.sqrt(lambda); }
    const numerator = Math.max(0, a * a * b * b - a * a * y1 * y1 - b * b * x1 * x1);
    const k = (large === sweep ? -1 : 1) * Math.sqrt(numerator / (a * a * y1 * y1 + b * b * x1 * x1));
    const c1 = (k * a * y1) / b;
    const c2 = (-k * b * x1) / a;
    const ox = cos * c1 - sin * c2 + (x + ex) / 2;
    const oy = sin * c1 + cos * c2 + (y + ey) / 2;
    const start = Math.atan2((y1 - c2) / b, (x1 - c1) / a);
    let delta = Math.atan2((-y1 - c2) / b, (-x1 - c1) / a) - start;
    if (!sweep && delta > 0) delta -= Math.PI * 2;
    if (sweep && delta < 0) delta += Math.PI * 2;
    curve((t) => {
      const ang = start + delta * t;
      return [ox + a * Math.cos(ang) * cos - b * Math.sin(ang) * sin, oy + a * Math.cos(ang) * sin + b * Math.sin(ang) * cos];
    });
    x = ex; y = ey;
  };
  while (i < tokens.length) {
    if (/[a-z]/i.test(tokens[i])) cmd = tokens[i++];
    const rel = cmd === cmd.toLowerCase();
    const [bx, by] = [rel ? x : 0, rel ? y : 0];
    const c = cmd.toUpperCase();
    if (c === 'Z') { current.closed = true; x = sx; y = sy; prev = c; current = null; continue; }
    if (c === 'M') {
      x = bx + num(); y = by + num(); sx = x; sy = y;
      current = { points: [[x, y]], closed: false };
      subpaths.push(current);
      cmd = rel ? 'l' : 'L';
      prev = c;
      continue;
    }
    if (!current) { current = { points: [[x, y]], closed: false }; subpaths.push(current); sx = x; sy = y; }
    if (c === 'L') lineTo(bx + num(), by + num());
    else if (c === 'H') lineTo((rel ? x : 0) + num(), y);
    else if (c === 'V') lineTo(x, (rel ? y : 0) + num());
    else if (c === 'C') cubic(bx + num(), by + num(), bx + num(), by + num(), bx + num(), by + num());
    else if (c === 'S') {
      const [rx, ry] = 'CS'.includes(prev) ? [2 * x - cx, 2 * y - cy] : [x, y];
      cubic(rx, ry, bx + num(), by + num(), bx + num(), by + num());
    } else if (c === 'Q') quad(bx + num(), by + num(), bx + num(), by + num());
    else if (c === 'T') {
      const [rx, ry] = 'QT'.includes(prev) ? [2 * x - cx, 2 * y - cy] : [x, y];
      quad(rx, ry, bx + num(), by + num());
    } else if (c === 'A') arc(num(), num(), num(), flag(), flag(), bx + num(), by + num());
    else fail(`不认识的路径命令 ${cmd}`);
    prev = c;
  }
  return subpaths;
}
const ellipse = (cx, cy, r) => [{ closed: true, points: Array.from({ length: 96 }, (_, i) => [cx + r * Math.cos((i / 96) * Math.PI * 2), cy + r * Math.sin((i / 96) * Math.PI * 2)]) }];
const roundRect = (x, y, w, h, r) => {
  const q = Math.min(r, w / 2, h / 2);
  return pathPoints(`M${x + q} ${y}H${x + w - q}A${q} ${q} 0 0 1 ${x + w} ${y + q}V${y + h - q}A${q} ${q} 0 0 1 ${x + w - q} ${y + h}H${x + q}A${q} ${q} 0 0 1 ${x} ${y + h - q}V${y + q}A${q} ${q} 0 0 1 ${x + q} ${y}Z`);
};

const shapes = [];
let flip = false;
for (const [, closing, tag, raw] of body.matchAll(/<(\/?)(path|circle|rect|g)\b([^>]*?)\/?>/g)) {
  const a = attrs(raw);
  if (tag === 'g') { flip = !closing && /scale\(-1/.test(a.transform || ''); continue; }
  let subpaths;
  if (tag === 'path') subpaths = pathPoints(a.d);
  else if (tag === 'circle') subpaths = ellipse(+a.cx, +a.cy, +a.r);
  else subpaths = roundRect(+a.x, +a.y, +a.width, +a.height, +(a.rx || 0));
  if (flip) subpaths = subpaths.map((s) => ({ ...s, points: s.points.map(([x, y]) => [24 - x, y]) }));
  const inherited = attrs(symbolAttrs);
  const cut = /fd-icon-cut/.test(a.style || '');
  shapes.push({
    subpaths,
    cut,
    fill: (a.fill ?? inherited.fill) !== 'none',
    stroke: cut || (a.stroke ?? inherited.stroke) !== 'none',
    evenOdd: a['fill-rule'] === 'evenodd',
    width: +(a['stroke-width'] || 1.9),
  });
}

// ---------- 光栅化：到边的距离做抗锯齿 ----------
const segmentsOf = (subpaths, close) => subpaths.flatMap(({ points, closed }) => {
  const list = points.length === 1 ? [[points[0], points[0]]] : points.slice(1).map((p, i) => [points[i], p]);
  if ((closed || close) && points.length > 2) list.push([points[points.length - 1], points[0]]);
  return list;
});
const distance = (px, py, segments) => {
  let best = Infinity;
  for (const [[ax, ay], [bx, by]] of segments) {
    const dx = bx - ax;
    const dy = by - ay;
    const len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
    const d = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
};
const inside = (px, py, segments, evenOdd) => {
  let winding = 0;
  let crossings = 0;
  for (const [[ax, ay], [bx, by]] of segments) {
    if ((ay <= py) === (by <= py)) continue;
    if (ax + ((py - ay) / (by - ay)) * (bx - ax) > px) { crossings += 1; winding += by > ay ? 1 : -1; }
  }
  return evenOdd ? crossings % 2 === 1 : winding !== 0;
};
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const background = (y, size) => top.map((v, i) => v + (bottom[i] - v) * (y / (size - 1)));

function render(size, ratio) {
  const px = new Float64Array(size * size * 3);
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) px.set(background(y, size), (y * size + x) * 3);
  const scale = (size * ratio) / 24;
  const offset = (size * (1 - ratio)) / 2;
  for (const shape of shapes) {
    const scaled = shape.subpaths.map((s) => ({ closed: s.closed, points: s.points.map(([x, y]) => [offset + x * scale, offset + y * scale]) }));
    const half = (shape.width * scale) / 2;
    const edges = shape.stroke ? segmentsOf(scaled, false) : [];
    const area = shape.fill && !shape.cut ? segmentsOf(scaled, true) : [];
    const all = scaled.flatMap((s) => s.points);
    const lo = (i) => Math.max(0, Math.floor(Math.min(...all.map((p) => p[i])) - half - 1));
    const hi = (i) => Math.min(size - 1, Math.ceil(Math.max(...all.map((p) => p[i])) + half + 1));
    for (let y = lo(1); y <= hi(1); y += 1) {
      for (let x = lo(0); x <= hi(0); x += 1) {
        const cx = x + 0.5;
        const cy = y + 0.5;
        let cover = edges.length ? clamp01(half - distance(cx, cy, edges) + 0.5) : 0;
        if (area.length && cover < 1) {
          const d = distance(cx, cy, area);
          cover = Math.max(cover, clamp01(0.5 + (inside(cx, cy, area, shape.evenOdd) ? d : -d)));
        }
        if (!cover) continue;
        const color = shape.cut ? background(y, size) : [255, 255, 255];
        const at = (y * size + x) * 3;
        for (let i = 0; i < 3; i += 1) px[at + i] += (color[i] - px[at + i]) * cover;
      }
    }
  }
  return px;
}

// ---------- 写 PNG（不带透明通道，iOS 要求） ----------
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const tagged = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc(tagged));
  return Buffer.concat([head, tagged, tail]);
};
function png(size, px) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // 位深
  ihdr[9] = 2; // RGB
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y += 1) for (let i = 0; i < size * 3; i += 1) raw[y * (size * 3 + 1) + 1 + i] = Math.round(px[y * size * 3 + i]);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

fs.mkdirSync(out, { recursive: true });
for (const [file, size, ratio] of [['apple-touch-icon.png', 180, 0.6], ['icon-192.png', 192, 0.6], ['icon-512.png', 512, 0.6], ['icon-maskable-512.png', 512, 0.5]]) {
  fs.writeFileSync(path.join(out, file), png(size, render(size, ratio)));
}
const mid = `#${top.map((v, i) => Math.round((v + bottom[i]) / 2).toString(16).padStart(2, '0')).join('')}`;
const vector = body.replaceAll('currentColor', '#fff').replace(/style="stroke:var\(--fd-icon-cut[^"]*"/g, `stroke="${mid}"`);
const { fill, stroke } = attrs(symbolAttrs);
const paint = (v) => (v === 'currentColor' ? '#fff' : v);
fs.writeFileSync(path.join(out, 'icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient><rect width="512" height="512" rx="115" fill="url(#g)"/><g transform="translate(102.4 102.4) scale(12.8)" fill="${paint(fill)}" stroke="${paint(stroke)}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${vector}</g></svg>\n`);
console.log(`已生成到 ${path.resolve(out)}（图标 ${glyph}）`);
