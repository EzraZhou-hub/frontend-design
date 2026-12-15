/*
 * visual-audit.js · 审美体检
 *
 * 在浏览器里对当前页面运行，返回一个可序列化的对象：
 *   summary —— 超出建议的项目，一条一句
 *   counts  —— 字号、字重、字族、圆角、阴影、文字颜色、高饱和色块面积、粗体占比的统计；
 *              页面有 3 个以上小组件时，小组件按单个统计（counts.widgets），整屏统计不含它们
 *   issues  —— 低对比文字、过小的点击目标、重复边界、卡片套卡片、中文排版问题、过长的行、横向溢出
 *
 * 用法
 *   Playwright：const report = await page.evaluate(fs.readFileSync("scripts/visual-audit.js", "utf8"));
 *   开发者工具：整段粘贴到控制台。
 *
 * 结果是线索，不是判决。只统计当前渲染出来的元素，不含伪元素；
 * 背景是图片、渐变或玻璃时，对比度记为「无法判断」，要看截图确认。
 * 每个检查宽度、亮暗两种主题各跑一次。
 */
(() => {
  const LIMITS = {
    fontSizes: 5,
    fontWeights: 3,
    fontFamilies: 2,
    radii: 5,
    shadows: 3,
    neutralTextColors: 4,
    colorTextHues: 3,
    saturatedArea: 0.1,
    boldShare: 0.25,
  };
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
      if (multiLine && lineHeight / size < 1.4) {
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

  // ---------- 可点目标 ----------
  const TARGETS = [
    "a[href]", "button", 'input:not([type="hidden"])', "select", "textarea", "summary",
    '[role="button"]', '[role="switch"]', '[role="tab"]', '[role="checkbox"]', '[role="radio"]',
    '[role="menuitem"]', '[role="option"]', '[tabindex]:not([tabindex="-1"])',
  ].join(", ");
  for (const el of document.querySelectorAll(TARGETS)) {
    if (el.closest("[inert]") || el.matches(":disabled")) continue;
    if (el.matches(".fd-wheel__item")) continue; // 滚轮的操作目标是整个滚轮；刻度被 3D 变换压扁后的外框不代表可点面积
    const rect = rendered(el);
    if (!rect || opacityOf(el) < 0.05) continue; // 淡出到看不见的（例如收起的灵动岛）不算
    if (el.matches("a") && css(el).display === "inline") {
      const inSentence = [...(el.parentElement?.childNodes ?? [])].some(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim(),
      );
      if (inSentence) continue; // 句中链接不计
    }
    const side = Math.min(rect.width, rect.height);
    const label = `${describe(el)} ${Math.round(rect.width)}×${Math.round(rect.height)}`;
    if (side < 24) note(issues.targetsUnder24, label);
    else if (side < 44) note(issues.targetsUnder44, label);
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
    cjkTightLeading: "处多行中文行高低于 1.4",
    longLines: "处段落每行超过约 42 个字宽",
    targetsUnder24: "个可点目标小于 24px（WCAG 2.5.8）",
    stackedBoundaries: "个元素同时有描边、阴影和底色",
    doubleBoundaries: "个表面已有底色差又加描边（一组只需一层边界）",
    nestedCards: "处卡片套卡片",
    horizontalOverflow: "处页面级横向溢出",
    targetsUnder44: "个可点目标小于 44px（触屏建议值，纯桌面界面可放宽）",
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
      saturatedAreaPct: Math.round(areaRatio * 1000) / 10,
      boldTextPct: Math.round(boldShare * 1000) / 10,
      widgets: widgetMode ? widgetRows : "（页面小组件少于 3 个，按整屏统计）",
    },
    issues,
  };
})();
