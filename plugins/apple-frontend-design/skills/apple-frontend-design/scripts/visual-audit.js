/*
 * visual-audit.js · 审美体检
 *
 * 在浏览器里对当前页面运行，返回一个可序列化的对象：
 *   summary —— 超出建议的项目，一条一句
 *   counts  —— 字号、字重、字族、圆角、阴影、文字颜色、高饱和色块面积、粗体占比的统计；
 *              页面有 3 个以上小组件时，小组件按单个统计（counts.widgets），整屏统计不含它们；
 *              counts.offPalette 列出不在 iOS 26 色板里的颜色：改造已有项目时，换色前它是旧颜色清单，换完应为空
 *   issues  —— 低对比文字、过小的点击目标、重复边界、卡片套卡片、中文排版问题、过长的行、横向溢出
 *
 * 用法
 *   Playwright：const report = await page.evaluate(fs.readFileSync("scripts/visual-audit.js", "utf8"));
 *   开发者工具：整段粘贴到控制台。
 *
 * 结果是线索，不是判决。只统计当前渲染出来的元素，除配色检查外不含伪元素；
 * 背景是图片、渐变或玻璃时，对比度记为「无法判断」，要看截图确认。
 * 用户点名保留的品牌色，先在页面里写 window.FD_AUDIT_KEEP = ["#e11d48"]，配色检查就把它和它的深浅变化当作色板内的颜色。
 * 每个检查宽度、亮暗两种主题各跑一次。
 */
(() => {
  const LIMITS = {
    fontSizes: 4,
    fontWeights: 3,
    fontFamilies: 2,
    radii: 5,
    shadows: 3,
    neutralTextColors: 4,
    colorTextHues: 3,
    saturatedArea: 0.1,
    boldShare: 0.25,
  };
  // iOS 26 色板。SYSTEM_COLORS：苹果人机界面指南公布的 12 个系统色（默认浅、默认深、高对比浅、高对比深），
  // 倒数第二行是 assets/starter/tokens.css 里为文字和开关对比度微调的值，末行是活动圆环的三种颜色；
  // DARK_TEXT 只作深色底上的文字，当填充用不算
  const SYSTEM_COLORS = `
    ff383c ff4245 e9152d ff6165  ff8d28 ff9230 c55300 ffa056  ffcc00 ffd600 a16a00 fedf43  34c759 30d158 008932 4ad968
    00c8b3 00dac3 008575 54dfcb  00c3d0 00d2e0 008198 3bddec  00c0e8 3cd3fe 007eae 6dd9ff  0088ff 0091ff 1e6ef4 5cb8ff
    6155f5 6d7cff 564ade a7aaff  cb30e0 db34f2 b02fc2 ea8dff  ff2d55 ff375f e7124d ff8ac4  ac7f5e b78a66 956d51 dba679
    1063e8 d40325 b54b00 956201 007d2d 017a6c 00768b 0073a0 ae2dc0 d30244 2e9e4f
    fa114f 92e82a 1eeaef`;
  const DARK_TEXT = "3c9eff ff6b65 8193fe ea5eff ff697a";
  const SYSTEM_GRAYS = `
    ffffff f2f2f7 ebebf0 e5e5ea d8d8dc d1d1d6 c7c7cc bcbcc0 aeaeb2 8e8e93 7c7c80 6c6c70 636366 545456 48484a 444446
    3a3a3c 363638 2c2c2e 242426 1c1c1e 000000  1d1d1f f5f5f7 6e6e73 98989f a1a1a6 86868b 78787d 767680 3c3c43 545458`;
  // 浅染的来源：浅色 10%、深色 16%（见 references/color-material.md）
  const LIGHT_WASH = "1e6ef4 6155f5 008932 c55300 e7124d e9152d b02fc2 008198";
  const DARK_WASH = "3c9eff 8193fe 30d158 ff9230 ff697a ff6b65 ea5eff 00d2e0";
  // 组件库会从主色和三个状态色按比例派生深浅（Element Plus 的 light-3…light-9、dark-2，Bootstrap 的 subtle）
  const DERIVED_FROM = "1e6ef4 1063e8 e9152d c55300 008932";
  const KEEP = 6;
  const CJK = /[぀-ヿ㐀-䶿一-鿿豈-﫿가-힯]/;
  const root = document.documentElement;

  const styleCache = new WeakMap();
  const css = (el) => {
    let style = styleCache.get(el);
    if (!style) {
      style = getComputedStyle(el);
      styleCache.set(el, style);
    }
    return style;
  };

  const describe = (el) => {
    let name = el.tagName.toLowerCase();
    if (el.id) name += `#${el.id}`;
    const classes = [...el.classList].slice(0, 2);
    if (classes.length) name += `.${classes.join(".")}`;
    const text = (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 14);
    return text ? `${name}「${text}」` : name;
  };

  const bucket = () => ({ count: 0, examples: [] });
  const note = (target, text) => {
    target.count += 1;
    if (target.examples.length < KEEP) target.examples.push(text);
  };
  const tally = (map, key, el) => {
    const entry = map.get(key) || { n: 0, examples: [] };
    entry.n += 1;
    if (entry.examples.length < 2) entry.examples.push(describe(el));
    map.set(key, entry);
  };

  // ---------- 颜色 ----------
  const alphaOf = (token) => {
    if (token === undefined) return 1;
    return token.endsWith("%") ? parseFloat(token) / 100 : parseFloat(token);
  };

  // OKLab → sRGB（0–255），超出色域的部分截断
  function oklabToRgb(L, a, b, alpha) {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const encode = (x) => {
      const v = Math.min(1, Math.max(0, x));
      return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
    };
    return {
      r: encode(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
      g: encode(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
      b: encode(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
      a: alpha,
    };
  }

  const NUM = "(-?[\\d.]+(?:e[+-]?\\d+)?%?|none)";
  const RE_RGB = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[,/]\s*([\d.]+%?))?\s*\)$/;
  const RE_SRGB = new RegExp(`^color\\(srgb\\s+${NUM}\\s+${NUM}\\s+${NUM}\\s*(?:\\/\\s*${NUM})?\\s*\\)$`);
  const RE_OKLAB = new RegExp(`^oklab\\(\\s*${NUM}\\s+${NUM}\\s+${NUM}\\s*(?:\\/\\s*${NUM})?\\s*\\)$`);
  const RE_OKLCH = new RegExp(`^oklch\\(\\s*${NUM}\\s+${NUM}\\s+${NUM}(?:deg)?\\s*(?:\\/\\s*${NUM})?\\s*\\)$`);
  const num = (token, percentScale = 1) => {
    if (token === undefined || token === "none") return 0;
    return token.endsWith("%") ? (parseFloat(token) / 100) * percentScale : parseFloat(token);
  };

  // 能换算 rgb()、color(srgb)、oklab()、oklch()；lab()、lch() 等返回 null，按「无法判断」处理
  function parseColor(value) {
    if (!value || value === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
    let m = value.match(RE_RGB);
    if (m) return { r: +m[1], g: +m[2], b: +m[3], a: alphaOf(m[4]) };
    m = value.match(RE_SRGB);
    if (m) return { r: num(m[1], 1) * 255, g: num(m[2], 1) * 255, b: num(m[3], 1) * 255, a: m[4] ? num(m[4], 1) : 1 };
    m = value.match(RE_OKLAB);
    if (m) return oklabToRgb(num(m[1], 1), num(m[2], 0.4), num(m[3], 0.4), m[4] ? num(m[4], 1) : 1);
    m = value.match(RE_OKLCH);
    if (m) {
      const chroma = num(m[2], 0.4);
      const hue = (num(m[3]) * Math.PI) / 180;
      return oklabToRgb(num(m[1], 1), chroma * Math.cos(hue), chroma * Math.sin(hue), m[4] ? num(m[4], 1) : 1);
    }
    return null;
  }

  const over = (top, bottom) => {
    const a = top.a + bottom.a * (1 - top.a);
    if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
    const mix = (k) => (top[k] * top.a + bottom[k] * bottom.a * (1 - top.a)) / a;
    return { r: mix("r"), g: mix("g"), b: mix("b"), a };
  };

  const channel = (v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = (c) => 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
  const contrast = (a, b) => {
    const x = luminance(a);
    const y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  const toHex = (c) =>
    "#" + [c.r, c.g, c.b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("");

  function hsl(c) {
    const r = c.r / 255;
    const g = c.g / 255;
    const b = c.b / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    if (d === 0) return { h: 0, s: 0, l };
    const s = d / (1 - Math.abs(2 * l - 1));
    let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
    return { h, s, l };
  }

  // ---------- iOS 26 配色：这个颜色在不在色板里 ----------
  function toOklab(c) {
    const r = channel(c.r);
    const g = channel(c.g);
    const b = channel(c.b);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  }
  const hexList = (text) =>
    (text.match(/[\da-f]{6}/gi) || []).map((h) => ({
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4), 16),
    }));
  const kept = hexList([].concat(window.FD_AUDIT_KEEP || []).join(" "));
  const systemColors = [...hexList(SYSTEM_COLORS), ...kept];
  const solid = [...systemColors, ...hexList(SYSTEM_GRAYS)].map(toOklab);
  const darkText = hexList(DARK_TEXT);
  const darkTextLab = darkText.map(toOklab);
  // OKLab 距离 0.006 以内肉眼分不出，算同一个颜色
  const near = (list, [L, a, b]) => list.some((p) => Math.hypot(L - p[0], a - p[1], b - p[2]) <= 0.006);

  // 混色落在「系统色—底色」的连线上。color-mix() 的结果按宽范围认；写死的 rgb 只认浅染和主色、状态色的派生深浅，
  // 否则米色、藏青这类旧底色也会被当成「很淡的浅染」放过
  const onMixLine = (c, hue, base, from, to) => {
    const d = [hue.r - base.r, hue.g - base.g, hue.b - base.b];
    const v = [c.r - base.r, c.g - base.g, c.b - base.b];
    const t = (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2);
    return t >= from && t <= to && Math.hypot(v[0] - t * d[0], v[1] - t * d[1], v[2] - t * d[2]) <= 3;
  };
  const [WHITE, CANVAS, DARK_1, DARK_2, BLACK] = hexList("ffffff f2f2f7 1c1c1e 2c2c2e 000000");
  const HARD_MIXES = [
    [[...hexList(LIGHT_WASH), ...kept], WHITE, 0.08, 0.12],
    [[...hexList(DARK_WASH), ...kept], DARK_1, 0.14, 0.18],
    // 只认组件库实际用的几档比例，放宽成连续区间会把 #3b82f6 这类别的蓝也放过
    ...[0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8].map((t) => [[...hexList(DERIVED_FROM), ...kept], WHITE, t - 0.015, t + 0.015]),
    ...[0.8, 0.85].map((t) => [[...hexList(DERIVED_FROM), ...kept], BLACK, t - 0.015, t + 0.015]),
  ];
  const anyHue = [...systemColors, ...darkText];
  const CSS_MIXES = [WHITE, CANVAS, DARK_1, DARK_2, BLACK].map((base) => [anyHue, base, 0.03, 1]);
  const paletteMemo = new Map();
  function inPalette(c, { mixed = false, glyph = false } = {}) {
    const key = `${toHex(c)} ${mixed} ${glyph}`;
    if (!paletteMemo.has(key)) {
      const lab = toOklab(c);
      paletteMemo.set(
        key,
        near(solid, lab) ||
          (glyph && near(darkTextLab, lab)) ||
          (mixed ? CSS_MIXES : HARD_MIXES).some(([hues, base, from, to]) => hues.some((hue) => onMixLine(c, hue, base, from, to))),
      );
    }
    return paletteMemo.get(key);
  }

  // 渐变底：取出所有色标，文字对比度按最差的一个色标算；带图片的渐变无法判断
  function gradientColors(image) {
    if (!/gradient\(/.test(image) || /url\(/.test(image)) return null;
    const found = image.match(/(?:rgba?|color|oklab|oklch)\([^)]*\)/g);
    if (!found) return null;
    const colors = found.map(parseColor).filter((c) => c && c.a >= 0.5);
    return colors.length ? colors : null;
  }

  // 元素背后实际的颜色：从根往下合成；不透明底色会盖住下面的一切。
  // 纯色渐变按色标逐个检查（spread）；图片和背景模糊（玻璃）无法判断，记为不确定
  function backdropOf(el) {
    const chain = [];
    for (let node = el; node; node = node.parentElement) chain.unshift(node);
    let color = { r: 255, g: 255, b: 255, a: 1 };
    let spread = null;
    let uncertain = false;
    for (const node of chain) {
      const style = css(node);
      const bg = parseColor(style.backgroundColor);
      if (bg === null) uncertain = true;
      else if (bg.a >= 1) {
        color = bg;
        uncertain = false;
        spread = null;
      } else if (bg.a > 0) color = over(bg, color);
      if (style.backgroundImage !== "none") {
        const g = gradientColors(style.backgroundImage);
        if (g) {
          spread = g;
          color = g[0];
          uncertain = false;
        } else uncertain = true;
      }
      const filter = style.backdropFilter || style.webkitBackdropFilter || "none";
      if (filter !== "none") uncertain = true;
    }
    return { color, uncertain, spread };
  }

  const opacityOf = (el) => {
    let opacity = 1;
    for (let node = el; node; node = node.parentElement) opacity *= parseFloat(css(node).opacity);
    return opacity;
  };

  // 收起的父级（宽或高为 0 且裁切溢出）里的元素看不见
  function clippedAway(el) {
    for (let node = el.parentElement; node && node !== root; node = node.parentElement) {
      const style = css(node);
      if (style.overflowX !== "visible" || style.overflowY !== "visible") {
        const rect = node.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) return true;
      }
    }
    return false;
  }

  function rendered(el, minSize = 1) {
    const rect = el.getBoundingClientRect();
    if (rect.width <= minSize || rect.height <= minSize) return null;
    if (css(el).visibility === "hidden") return null;
    if (clippedAway(el)) return null;
    return rect;
  }

  // 元素自身文字实际占了几行（按文字片段的行框数，不受内边距影响）
  function lineCount(el) {
    const tops = new Set();
    for (const node of el.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE || !node.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const box of range.getClientRects()) if (box.width > 0) tops.add(Math.round(box.top));
    }
    return tops.size;
  }

  const all = [...document.body.querySelectorAll("*")].filter(
    (el) => !el.closest("svg, script, style, template, noscript"),
  );

  const fontSizes = new Map();
  const fontWeights = new Map();
  const families = new Map();
  const radii = new Map();
  const shadows = new Map();
  const neutralText = new Map();
  const colorHues = new Map();
  let pills = 0;
  let saturatedArea = 0;
  let textCount = 0;
  let boldCount = 0;

  const issues = {
    lowContrast: bucket(),
    uncertainContrast: bucket(),
    smallText: bucket(),
    cjkNegativeTracking: bucket(),
    cjkItalic: bucket(),
    cjkTightLeading: bucket(),
    longLines: bucket(),
    targetsUnder24: bucket(),
    targetsUnder44: bucket(),
    stackedBoundaries: bucket(),
    doubleBoundaries: bucket(),
    nestedCards: bucket(),
    horizontalOverflow: bucket(),
  };

  // 小组件仪表盘：整屏会有很多字号和颜色，这是正常的，改为检查每个小组件内部
  const widgetList = [...document.querySelectorAll(".fd-widget")].filter((w) => rendered(w, 2));
  const widgetMode = widgetList.length >= 3;
  const wStats = new Map();

  // ---------- 文字 ----------
  for (const el of all) {
    const own = [...el.childNodes]
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent)
      .join("")
      .trim();
    if (!own) continue;
    const rect = rendered(el);
    if (!rect) continue;
    const opacity = opacityOf(el);
    if (opacity < 0.05) continue;

    const style = css(el);
    const size = parseFloat(style.fontSize);
    const weight = parseInt(style.fontWeight, 10) || 400;
    // 小组件自成一体：整屏统计不含它们，改为按单个小组件检查。标签栏、头像、徽标这类固定件也不计入层级统计
    const widget = el.closest(".fd-widget");
    const grouped = widgetMode && !!widget;
    const counted = !grouped && !el.closest(".fd-tabbar, .fd-avatar, .fd-badge, .fd-gauge, .fd-appicon");
    if (grouped) {
      const w = wStats.get(widget) || { sizes: new Set(), weights: new Set() };
      w.sizes.add(Math.round(size * 2) / 2);
      if (size < 28) w.weights.add(weight);
      wStats.set(widget, w);
    }
    if (counted) {
      textCount += 1;
      if (weight >= 600 && size < 24) boldCount += 1;
      tally(fontSizes, `${Math.round(size * 2) / 2}px`, el);
      if (size < 28) tally(fontWeights, String(weight), el); // 超大数字（≥28px）不计字重档
      const family = style.fontFamily.split(",")[0].trim().replace(/["']/g, "");
      if (!/mono|consolas|menlo|courier/i.test(style.fontFamily)) tally(families, family, el);
    }

    const fg = parseColor(style.color);
    if (fg) {
      if (counted) {
        const { h, s, l } = hsl(fg);
        if (s < 0.12 || l > 0.95 || l < 0.05) tally(neutralText, toHex(fg), el);
        else tally(colorHues, `${(Math.round(h / 30) * 30) % 360}°`, el);
      }

      // 滚轮上未选中的刻度按距离淡出，这是 iOS 滚轮的表达方式；取值由全不透明的选中项和 aria 承载，所以不按正文标准查
      const fadedScale = !!el.closest('.fd-wheel__item:not([aria-selected="true"])');
      if (!fadedScale && !el.closest(":disabled, [aria-disabled='true']")) {
        const back = backdropOf(el);
        if (back.uncertain) note(issues.uncertainContrast, describe(el));
        else {
          let worst = Infinity;
          let worstShown = null;
          let worstBack = null;
          for (const c of back.spread || [back.color]) {
            const shown = over({ ...fg, a: fg.a * opacity }, c);
            const ratio = contrast(shown, c);
            if (ratio < worst) { worst = ratio; worstShown = shown; worstBack = c; }
          }
          const large = size >= 24 || (size >= 18.66 && weight >= 700);
          const need = large ? 3 : 4.5;
          if (worst < need) {
            note(issues.lowContrast, `${describe(el)} ${worst.toFixed(2)}:1，需 ${need}:1（${toHex(worstShown)} / ${toHex(worstBack)}）`);
          }
        }
      }
    }

    if (size < 12) note(issues.smallText, `${describe(el)} ${size}px`);

    const lineHeight = Number.isFinite(parseFloat(style.lineHeight)) ? parseFloat(style.lineHeight) : size * 1.3;
    const multiLine = lineCount(el) >= 2;
    if (CJK.test(own)) {
      const tracking = style.letterSpacing === "normal" ? 0 : parseFloat(style.letterSpacing);
      if (tracking < -0.05) note(issues.cjkNegativeTracking, `${describe(el)} ${style.letterSpacing}`);
      if (style.fontStyle !== "normal") note(issues.cjkItalic, describe(el));
      if (multiLine && lineHeight / size < (size >= 20 ? 1.19 : 1.4)) {
        note(issues.cjkTightLeading, `${describe(el)} 行高 ${(lineHeight / size).toFixed(2)}`);
      }
    }

    if (multiLine && el.matches("p, li, dd, blockquote, figcaption") && rect.width / size > 42) {
      note(issues.longLines, `${describe(el)} 每行约 ${Math.round(rect.width / size)} 个字宽`);
    }
  }

  // ---------- 表面、圆角、阴影、边界 ----------
  const cards = new Set();
  for (const el of all) {
    const rect = rendered(el, 2);
    if (!rect || opacityOf(el) < 0.05) continue;
    const style = css(el);
    const bg = parseColor(style.backgroundColor);
    const hasBg = (bg !== null && bg.a > 0.02) || style.backgroundImage !== "none";
    const hasBorder = ["Top", "Right", "Bottom", "Left"].some(
      (side) =>
        parseFloat(style[`border${side}Width`]) > 0 &&
        style[`border${side}Style`] !== "none" &&
        (parseColor(style[`border${side}Color`])?.a ?? 1) > 0.02,
    );
    const hasShadow = style.boxShadow !== "none";
    if (!hasBg && !hasBorder && !hasShadow) continue;

    const side = Math.min(rect.width, rect.height);
    const raw = style.borderTopLeftRadius;
    let radius = parseFloat(raw) || 0;
    if (raw.includes("%")) radius = (side * radius) / 100;
    if (radius > 0) {
      if (radius >= side / 2 - 0.5) pills += 1;
      else if (Math.abs(rect.width - rect.height) < 2 && side <= 64 && radius / side >= 0.17 && radius / side <= 0.33) {
        tally(radii, "图标比例（约边长 23%）", el);
      } else tally(radii, `${Math.round(radius)}px`, el);
    }

    if (hasShadow) tally(shadows, style.boxShadow, el);
    if (hasBg && hasBorder && hasShadow) note(issues.stackedBoundaries, describe(el));

    // 表面已经靠底色和背景区分开，又加了一圈描边：一组只需一层边界（输入控件的描边是识别边界，不算）
    const isControl = el.matches("input, textarea, select, button, [role='button']");
    if (!isControl && radius > 0 && side > 64 && hasBorder && bg && bg.a >= 0.5 && style.backgroundImage === "none") {
      const behind = backdropOf(el.parentElement).color;
      if (contrast(over(bg, behind), behind) > 1.04) note(issues.doubleBoundaries, describe(el));
    }

    const cardLike = radius > 0 && hasBg && (hasBorder || hasShadow) && side > 64;
    if (cardLike) {
      for (let node = el.parentElement; node; node = node.parentElement) {
        if (cards.has(node)) {
          note(issues.nestedCards, `${describe(el)} 在 ${describe(node)} 里`);
          break;
        }
      }
      cards.add(el);
    }

    if (bg && bg.a >= 0.5 && style.backgroundImage === "none") {
      const { s, l } = hsl(bg);
      if (s > 0.45 && l > 0.2 && l < 0.8) saturatedArea += rect.width * rect.height;
    }
  }

  // ---------- 配色：列出 iOS 26 色板以外的颜色 ----------
  // 半透明颜色按它本来的颜色算，不按叠加后的结果；照片、视频、画布和内嵌页面里的颜色读不到，也不需要换
  const offPalette = new Map();
  const classicLook = root.dataset.fdLook === "classic";
  // 底座里刻意保留的拟物色：头像、应用图标、天气与音乐小组件、活动圆环
  const DECORATIVE = ".fd-avatar, .fd-appicon, .fd-widget--sky, .fd-widget--music, .fd-ring, .fd-legend";
  const RE_COLORS = /(?:rgba?|color|oklab|oklch)\([^)]*\)/g;
  const record = (value, role, el, area = 0) => {
    const c = parseColor(value);
    if (!c || c.a < 0.03) return;
    // 半透明的浅染本来就取自深色文字值（16%），所以也按文字的范围认
    const glyph = role === "文字" || role === "图形" || c.a < 0.3;
    if (inPalette(c, { mixed: value.startsWith("color("), glyph })) return;
    const key = toHex(c);
    const entry = offPalette.get(key) || { roles: new Map(), n: 0, area: 0, examples: [] };
    entry.n += 1;
    entry.roles.set(role, (entry.roles.get(role) || 0) + 1);
    entry.area += area;
    if (entry.examples.length < 2) entry.examples.push(describe(el));
    offPalette.set(key, entry);
  };
  const pageBox = Math.max(1, root.scrollWidth * root.scrollHeight);
  if (!classicLook) {
    for (const el of [root, document.body, ...all]) {
      if (el.matches(".fd-wallpaper") || el.closest(DECORATIVE)) continue; // 壁纸只跳过它自己，上面的控件照查
      const canvas = el === root || el === document.body;
      const rect = canvas ? null : rendered(el);
      if (!canvas && (!rect || opacityOf(el) < 0.05)) continue;
      const area = canvas ? pageBox : rect.width * rect.height;
      const own = css(el);
      for (const pseudo of [null, "::before", "::after"]) {
        const style = pseudo ? getComputedStyle(el, pseudo) : own;
        if (pseudo && (style.content === "none" || style.content === "normal")) continue;
        const name = pseudo ? "伪元素" : "";
        const masked = (style.maskImage || style.webkitMaskImage || "none") !== "none"; // 用遮罩画的图标
        record(style.backgroundColor, masked ? "图形" : `${name}背景`, el, pseudo || masked ? 0 : area);
        for (const stop of style.backgroundImage.match(RE_COLORS) || []) record(stop, `${name}渐变`, el);
        for (const shade of style.boxShadow.match(RE_COLORS) || []) record(shade, `${name}阴影`, el);
        const edges = ["Top", "Right", "Bottom", "Left"].filter(
          (side) => parseFloat(style[`border${side}Width`]) > 0 && style[`border${side}Style`] !== "none",
        );
        for (const edge of new Set(edges.map((side) => style[`border${side}Color`]))) record(edge, `${name}描边`, el);
      }
      const hasText = [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
      const isField = el.matches("textarea, select, input:not([type=range], [type=checkbox], [type=radio], [type=color], [type=file])");
      if (hasText || isField) record(own.color, "文字", el);
    }
    for (const el of document.body.querySelectorAll("svg, svg :is(path, rect, circle, ellipse, line, polyline, polygon, text, stop)")) {
      const svg = el.ownerSVGElement || el;
      if (svg.closest(DECORATIVE) || !rendered(svg) || opacityOf(svg) < 0.05) continue;
      const style = css(el);
      if (el === svg) {
        if (el.querySelector("use")) record(style.color, "图形", el); // 图标用 currentColor 画
      } else if (el.matches("stop")) record(style.stopColor, "图形", svg);
      else if (!el.closest("symbol, defs, clipPath, mask")) {
        for (const paint of [style.fill, style.stroke]) if (/^(rgb|color|okl)/.test(paint)) record(paint, "图形", svg);
      }
    }
  }

  // ---------- 可点目标 ----------
  const TARGETS = [
    "a[href]", "button", 'input:not([type="hidden"])', "select", "textarea", "summary",
    '[role="button"]', '[role="switch"]', '[role="tab"]', '[role="checkbox"]', '[role="radio"]',
    '[role="menuitem"]', '[role="option"]', '[tabindex]:not([tabindex="-1"])',
  ].join(", ");
  // 看得见的部分小、点击区用绝对定位的伪元素向外扩的控件（步进器、小圆按钮），按扩大后的范围算
  const hitSize = (el, rect) => {
    const box = { l: 0, t: 0, r: rect.width, b: rect.height };
    const own = css(el);
    if (own.position !== "static" && own.overflow === "visible") {
      for (const pseudo of ["::before", "::after"]) {
        const style = getComputedStyle(el, pseudo);
        if (style.content === "none" || style.content === "normal" || style.position !== "absolute" || style.pointerEvents === "none") continue;
        const [l, t, w, h] = [style.left, style.top, style.width, style.height].map(parseFloat);
        if (![l, t, w, h].every(Number.isFinite)) continue;
        const x = l + parseFloat(own.borderLeftWidth);
        const y = t + parseFloat(own.borderTopWidth);
        box.l = Math.min(box.l, x);
        box.t = Math.min(box.t, y);
        box.r = Math.max(box.r, x + w);
        box.b = Math.max(box.b, y + h);
      }
    }
    return [box.r - box.l, box.b - box.t];
  };
  // 紧凑密度是给鼠标用的桌面工作台，控件 32px 起就够；触屏上仍按 44px 查
  const minTarget = root.dataset.fdDensity === "compact" && matchMedia("(pointer: fine)").matches ? 32 : 44;
  for (const el of document.querySelectorAll(TARGETS)) {
    if (el.closest("[inert]") || el.matches(":disabled")) continue;
    if (el.matches(".fd-wheel__item")) continue; // 滚轮的操作目标是整个滚轮；刻度被 3D 变换压扁后的外框不代表可点面积
    if (el.matches(".fd-sidebar-link") && matchMedia("(pointer: fine)").matches) continue; // 鼠标下 40px 高，触屏上由样式加到 44px
    // 包着输入框的 label 整块都能点（搜索框、圆形复选框）
    const wrap = el.matches("input") ? el.closest("label") : null;
    const rect = rendered(el) && ((wrap && rendered(wrap)) || rendered(el));
    if (!rect || opacityOf(el) < 0.05) continue; // 淡出到看不见的（例如收起的灵动岛）不算
    if (el.matches("a") && css(el).display === "inline") {
      const inSentence = [...(el.parentElement?.childNodes ?? [])].some(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim(),
      );
      if (inSentence) continue; // 句中链接不计
    }
    const [width, height] = hitSize(wrap || el, rect);
    const side = Math.min(width, height);
    const label = `${describe(el)} ${Math.round(width)}×${Math.round(height)}`;
    if (side < 24) note(issues.targetsUnder24, label);
    else if (side < minTarget - 0.5) note(issues.targetsUnder44, label);
  }

  // ---------- 横向溢出 ----------
  const layoutWidth = root.clientWidth;
  if (root.scrollWidth > layoutWidth + 1) {
    for (const el of all) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.right <= layoutWidth + 1) continue;
      const parent = el.parentElement;
      if (parent && parent !== document.body && parent.getBoundingClientRect().right > layoutWidth + 1) continue;
      let insideScroller = false;
      for (let node = el.parentElement; node && node !== root; node = node.parentElement) {
        if (css(node).overflowX !== "visible") {
          insideScroller = true;
          break;
        }
      }
      if (!insideScroller) note(issues.horizontalOverflow, `${describe(el)} 右边缘 ${Math.round(rect.right)}px，布局宽 ${layoutWidth}px`);
    }
    if (!issues.horizontalOverflow.count) {
      note(issues.horizontalOverflow, `scrollWidth ${root.scrollWidth}px，布局宽 ${layoutWidth}px`);
    }
  }

  // ---------- 汇总 ----------
  const pageArea = Math.max(1, root.scrollWidth * root.scrollHeight);
  const areaRatio = saturatedArea / pageArea;
  const summary = [];
  const running = typeof document.getAnimations === "function"
    ? document.getAnimations().filter((animation) => animation.playState === "running").length
    : 0;
  if (running) summary.push(`有 ${running} 个过渡或动画正在进行，颜色和尺寸可能取到中间值；等它们结束后重跑`);
  const over_ = (map, limit, text) => {
    if (map.size > limit) summary.push(`${text} ${map.size} 种，建议不超过 ${limit} 种`);
  };
  over_(fontSizes, LIMITS.fontSizes, "字号");
  over_(fontWeights, LIMITS.fontWeights, "字重");
  over_(families, LIMITS.fontFamilies, "字族（不含等宽）");
  over_(radii, LIMITS.radii, "圆角档位（不含胶囊）");
  over_(shadows, LIMITS.shadows, "阴影");
  over_(neutralText, LIMITS.neutralTextColors, "中性文字颜色");
  over_(colorHues, LIMITS.colorTextHues, "彩色文字色相");
  if (areaRatio > LIMITS.saturatedArea) {
    summary.push(`高饱和色块约占页面 ${Math.round(areaRatio * 100)}%，建议不超过 ${LIMITS.saturatedArea * 100}%`);
  }
  if (offPalette.size) {
    summary.push(
      `${offPalette.size} 种颜色不在 iOS 26 色板里（见 counts.offPalette）；改造已有项目时照 references/recolor.md 换掉，留下的逐条写明理由`,
    );
  }
  const boldShare = textCount ? boldCount / textCount : 0;
  if (textCount >= 8 && boldShare > LIMITS.boldShare) {
    summary.push(`24px 以下的粗体文字占 ${Math.round(boldShare * 100)}%，建议不超过 ${LIMITS.boldShare * 100}%：只给真正的重点加粗`);
  }
  const widgetRows = [...wStats].map(([w, s]) => ({
    widget: (w.getAttribute("aria-label") || w.dataset.widget || "小组件").slice(0, 14),
    sizes: s.sizes.size,
    weights: s.weights.size,
  }));
  for (const w of widgetRows) {
    if (w.sizes > 4) summary.push(`小组件「${w.widget}」字号 ${w.sizes} 种，建议不超过 4 种`);
    if (w.weights > 3) summary.push(`小组件「${w.widget}」字重 ${w.weights} 种，建议不超过 3 种`);
  }
  const labels = {
    lowContrast: "处文字对比度不足",
    smallText: "处文字小于 12px",
    cjkNegativeTracking: "处中文用了负字距",
    cjkItalic: "处中文用了斜体",
    cjkTightLeading: "处多行中文行高太小（正文低于 1.4，20px 以上的标题低于 1.2）",
    longLines: "处段落每行超过约 42 个字宽",
    targetsUnder24: "个可点目标小于 24px（WCAG 2.5.8）",
    stackedBoundaries: "个元素同时有描边、阴影和底色",
    doubleBoundaries: "个表面已有底色差又加描边（一组只需一层边界）",
    nestedCards: "处卡片套卡片",
    horizontalOverflow: "处页面级横向溢出",
    targetsUnder44: `个可点目标小于 ${minTarget}px（${minTarget === 44 ? "触屏建议值" : "紧凑密度、鼠标操作的下限"}）`,
    uncertainContrast: "处文字压在图片、渐变或玻璃上，对比度要看截图确认",
  };
  for (const [key, text] of Object.entries(labels)) {
    if (issues[key].count) summary.push(`${issues[key].count} ${text}`);
  }
  if (!summary.length) summary.push("没有超出建议的项目；仍需对照截图做人工评审");

  const bySize = (a, b) => parseFloat(b[0]) - parseFloat(a[0]) || b[1].n - a[1].n;
  const byCount = (a, b) => b[1].n - a[1].n;
  const toObject = (map, sort = byCount) =>
    Object.fromEntries([...map].sort(sort).map(([key, v]) => [key, `${v.n} 处，如 ${v.examples.join("、")}`]));

  return {
    page: {
      url: location.href,
      viewport: `${innerWidth}×${innerHeight}`,
      layoutWidth,
      dpr: devicePixelRatio,
      colorScheme: css(root).colorScheme || "normal",
      theme: root.dataset.fdTheme ?? null,
    },
    summary,
    counts: {
      fontSizes: toObject(fontSizes, bySize),
      fontWeights: toObject(fontWeights),
      fontFamilies: toObject(families),
      radii: toObject(radii, bySize),
      pills,
      shadows: [...shadows].sort(byCount).map(([value, v]) => `${v.n} 处：${value.slice(0, 80)}`),
      neutralTextColors: toObject(neutralText),
      colorTextHues: toObject(colorHues),
      offPalette: classicLook
        ? "（经典外观，不按 iOS 26 色板检查）"
        : Object.fromEntries(
            [...offPalette]
              .sort((a, b) => b[1].area - a[1].area || b[1].n - a[1].n)
              .map(([hex, v]) => {
                const roles = [...v.roles].map(([role, n]) => `${role} ${n} 处`).join("、");
                const share = Math.round((v.area / pageBox) * 100);
                return [hex, `${roles}${share ? `，约占页面 ${Math.min(100, share)}%` : ""}，如 ${v.examples.join("、")}`];
              }),
          ),
      saturatedAreaPct: Math.round(areaRatio * 1000) / 10,
      boldTextPct: Math.round(boldShare * 1000) / 10,
      widgets: widgetMode ? widgetRows : "（页面小组件少于 3 个，按整屏统计）",
    },
    issues,
  };
})();
