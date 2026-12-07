#!/usr/bin/env node
// check-tables: flags badly laid-out tables in a rendered page (HTML file or URL) or in Markdown.
//
//   node check-tables.mjs PAGE.html | https://...      render at 1440, 900 and 390 px with Playwright
//   node check-tables.mjs FILE.md                       static checks on pipe tables (no browser)
//   node check-tables.mjs --widths 1440,390 PAGE.html   choose the viewport widths
//   node check-tables.mjs --md-width 700 FILE.md        text-column width the Markdown will render in
//   node check-tables.mjs --all PAGE.html                every hit, without the per-rule and WARN caps
//   node check-tables.mjs --list                        print every rule with its fix
//
// Output: one line per hit, "SOURCE table T row R col C (HEADER): FAIL|WARN rule-id "match" -> fix [widths]".
// Row 0 is the header row; rows and columns count from 1. Exit 0 with no FAIL, 1 on any FAIL, 2 on a usage error,
// 3 when Playwright or Chrome is missing. UNSCHMUCKIFY=off prints one line and exits 0.
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

// Budgets. Column budget: one column per 175 px of available width (700 px -> 4, 1200 px -> 6).
const PX_PER_COLUMN = 175;
const WORDS_WARN = 12;      // a cell over this many words is WARN
const WORDS_FAIL = 20;      // over this many is FAIL
const LINES_FAIL = 6;       // a row taller than this many text lines is FAIL
const LINES_WARN = 4;
const MIN_COL_PX = 64;      // a wrapping column narrower than this is WARN
const PHONE_PX = 600;       // below this width a wide table must stack into cards or scroll
const HEADER_WORDS = 4;
const DEFAULT_WIDTHS = [1440, 900, 390];
const DEFAULT_MD_WIDTH = 880; // GitHub's Markdown column at a desktop window

const RULES = {
  'column-budget': 'more columns than the width holds (one per 175 px): transpose, split the table, or scroll it horizontally with a sticky first column',
  'cell-words': 'a cell over about 12 words: move the explanation to a detail row, a note under the table, or the text',
  'row-height': 'a row many lines tall: shorten the longest cell, or move its detail out of the table',
  'code-break': 'a code identifier broken mid-token: use word-break:normal and overflow-wrap:normal on code, add <wbr> after _ . /, or give the column a min-width',
  'narrow-column': 'a column too narrow for its words: drop a column, or give this one a min-width',
  'overflow-unscrolled': 'the table is wider than its space and nothing scrolls it: wrap it in a container with overflow-x:auto, or cut columns',
  'no-sticky-column': 'the table scrolls sideways but its first column scrolls away: make the first column position:sticky; left:0',
  'phone-layout': 'on a phone the table neither stacks into labeled cards nor scrolls: stack rows below 600 px, or scroll it',
  'empty-column': 'a column with no values: delete it',
  'back-reference': 'a cell that points at another row ("same as hop 4"): repeat the value, or factor it into a shared note',
  'header-wrap': 'a header that wraps or runs long: shorten it to a few words and set white-space:nowrap',
  'number-align': 'a numeric column not right-aligned with tabular figures: text-align:right; font-variant-numeric:tabular-nums',
  'unit-in-cells': 'every cell repeats the same unit: put the unit in the header once',
  'link-text': 'link text that is a raw path, URL or identifier: give the link readable text in its own short column',
  'no-row-separation': 'many rows with no rules or zebra stripes: add a light rule between rows, or alternate row backgrounds',
};

function usage(msg) {
  if (msg) console.log(`check-tables: ${msg}`);
  console.log('usage: check-tables [--widths 1440,900,390] [--md-width PX] [--all] PAGE.html|URL|FILE.md ...   (--list prints the rules)');
  process.exit(2);
}

const args = process.argv.slice(2);
if (args.includes('--list')) {
  for (const [id, fix] of Object.entries(RULES)) console.log(`${id}: ${fix}`);
  process.exit(0);
}
if (args.includes('--help') || args.includes('-h')) usage();
if ((process.env.UNSCHMUCKIFY || '').toLowerCase() === 'off') {
  console.log('check-tables: UNSCHMUCKIFY=off, skipped');
  process.exit(0);
}
let widths = DEFAULT_WIDTHS;
let mdWidth = DEFAULT_MD_WIDTH;
let showAll = false;
const inputs = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--widths') widths = (args[++i] || '').split(',').map(Number).filter(n => n > 0);
  else if (args[i] === '--md-width') mdWidth = Number(args[++i]);
  else if (args[i] === '--all') showAll = true;
  else if (args[i].startsWith('--')) usage(`unknown option ${args[i]}`);
  else inputs.push(args[i]);
}
if (!inputs.length) usage('no input');
if (!widths.length || !(mdWidth > 0)) usage('bad width');

const budgetFor = w => Math.max(2, Math.floor(w / PX_PER_COLUMN));
const words = s => (s.trim().match(/\S+/g) || []).length;
const clip = (s, n = 48) => { s = s.replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const BACKREF = /^\s*(?:(?:the\s+)?same\s+as|as(?:\s+in)?|see|like)\s+(?:hop|row|step|item|case|line|above|below|previous|#?\d)/i;
const DITTO = /^\s*(?:ditto|〃|"|''|as above|same|same as above)\s*\.?\s*$/i;
const RAWLINK = s => /^\s*(?:https?:\/\/|\.{0,2}\/)\S*$/.test(s) || (/^\S+$/.test(s.trim()) && /[\/_]|\.\w{1,5}$/.test(s.trim()) && s.trim().length > 12);
const NUMERIC = /^\s*[-+−]?[$€£]?\s*\d[\d,.\s]*(?:\s*(%|[a-zA-Zµ]{1,4}))?\s*$/;

// ---------- hits ----------
const hits = [];
function hit(src, t, row, col, header, sev, rule, match, width) {
  const table = src.replace(/:\d+$/, '') + '#' + t;
  const key = [src, t, row, col, rule].join('|');
  const old = hits.find(h => h.key === key);
  if (old) { if (width && !old.widths.includes(width)) old.widths.push(width); if (sev === 'FAIL') old.sev = 'FAIL'; return; }
  hits.push({ key, table, src, t, row, col, header, sev, rule, match, widths: width ? [width] : [] });
}

// ---------- Markdown ----------
function splitRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells = []; let cur = ''; let tick = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\' && s[i + 1] === '|') { cur += '|'; i++; continue; }
    if (c === '`') tick = !tick;
    if (c === '|' && !tick) { cells.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  cells.push(cur.trim());
  return cells;
}
const SEP = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;
// Cell text as a reader sees it: code spans kept literally, link targets, tags and emphasis marks dropped.
const plain = s => s.split('`').map((part, i) => i % 2 ? part
  : part.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, '').replace(/[*_]{1,2}([^*_]+)[*_]{1,2}/g, '$1')).join('');

function checkMarkdown(file) {
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  let fence = false, t = 0;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) { fence = !fence; continue; }
    if (fence || !lines[i].includes('|') || !SEP.test(lines[i + 1] || '')) continue;
    t++;
    const head = splitRow(lines[i]);
    const body = [];
    let j = i + 2;
    for (; j < lines.length && lines[j].includes('|') && lines[j].trim(); j++) body.push({ line: j + 1, cells: splitRow(lines[j]) });
    const src = `${file}:${i + 1}`;
    const n = head.length, budget = budgetFor(mdWidth);
    if (n > budget) hit(src, t, 0, 0, '', 'FAIL', 'column-budget', `${n} columns, budget ${budget} at ${mdWidth} px`);
    head.forEach((h, c) => {
      if (words(plain(h)) > HEADER_WORDS) hit(src, t, 0, c + 1, plain(h), 'WARN', 'header-wrap', clip(plain(h)));
      const vals = body.map(r => plain(r.cells[c] || '').trim());
      if (body.length && vals.every(v => v === '' || /^[-–—]$/.test(v))) hit(src, t, 0, c + 1, plain(h), 'FAIL', 'empty-column', plain(h) || '(no header)');
    });
    body.forEach((r, ri) => r.cells.forEach((cell, c) => {
      const txt = plain(cell), w = words(txt), hdr = plain(head[c] || '');
      const at = `${file}:${r.line}`;
      if (w > WORDS_FAIL) hit(at, t, ri + 1, c + 1, hdr, 'FAIL', 'cell-words', `${w} words: ${clip(txt)}`);
      else if (w > WORDS_WARN) hit(at, t, ri + 1, c + 1, hdr, 'WARN', 'cell-words', `${w} words: ${clip(txt)}`);
      if (BACKREF.test(txt) || DITTO.test(txt)) hit(at, t, ri + 1, c + 1, hdr, 'FAIL', 'back-reference', clip(txt));
      for (const m of cell.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)) {
        const text = m[1].replace(/`/g, '');
        if (text.trim() === m[2].trim() || RAWLINK(text)) hit(at, t, ri + 1, c + 1, hdr, 'WARN', 'link-text', clip(text));
      }
      for (const m of cell.matchAll(/`([^`]{25,})`/g)) if (!/\s/.test(m[1])) hit(at, t, ri + 1, c + 1, hdr, 'WARN', 'code-break', `${m[1].length}-char code token will wrap mid-word in a narrow column: ${clip(m[1])}`);
    }));
    i = j - 1;
  }
}

// ---------- rendered page ----------
// Runs inside the page. Returns raw measurements per table; judgement happens in Node.
function measure(cfg) {
  const out = [];
  const tables = [...document.querySelectorAll('table')].filter(t => {
    const r = t.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && t.getAttribute('role') !== 'presentation' && !t.closest('table:not(:scope)') && t.rows.length > 1;
  });
  const lineHeight = el => {
    const cs = getComputedStyle(el);
    const lh = parseFloat(cs.lineHeight);
    return Number.isFinite(lh) ? lh : parseFloat(cs.fontSize) * 1.2;
  };
  // Height of what the cell holds (not the cell box, which every cell in a row shares).
  const contentHeight = el => {
    const r = document.createRange();
    r.selectNodeContents(el);
    return r.getBoundingClientRect().height;
  };
  const scroller = t => {
    for (let e = t.parentElement; e && e !== document.body; e = e.parentElement) {
      const ox = getComputedStyle(e).overflowX;
      if (ox === 'auto' || ox === 'scroll') return { el: e, scrolls: e.scrollWidth > e.clientWidth + 1, kind: 'scroll' };
      if (ox === 'hidden' || ox === 'clip') return { el: e, scrolls: false, clipped: e.scrollWidth > e.clientWidth + 1, kind: 'clip' };
    }
    return null;
  };
  const OK_AFTER = /[_./\-:,=@#&?+\s)\]}>]/;
  const OK_BEFORE = /[_./\s(\[{<]/;
  // Breaks inside one <code>: walk its characters and note each line change that is not at a boundary.
  const codeBreaks = code => {
    if (code.getClientRects().length < 2) return [];
    const bad = [];
    const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let prevTop = null, prevCh = '', wbr = false, text = '';
    const lh = lineHeight(code);
    const range = document.createRange();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeType === 1) { if (n.tagName === 'WBR' || n.tagName === 'BR') wbr = true; continue; }
      const s = n.nodeValue;
      for (let i = 0; i < s.length; i++) {
        text += s[i];
        if (/\s/.test(s[i])) { prevCh = s[i]; continue; }
        range.setStart(n, i); range.setEnd(n, i + 1);
        const r = range.getClientRects()[0];
        if (!r) continue;
        if (prevTop !== null && r.top > prevTop + lh * 0.5 && !wbr && !OK_AFTER.test(prevCh) && !OK_BEFORE.test(s[i]) && s[i - 1] !== '­') {
          bad.push(text.slice(-12, -1) + '|' + s[i]);
        }
        prevTop = r.top; prevCh = s[i]; wbr = false;
      }
    }
    return bad.length ? [{ token: code.textContent, at: bad }] : [];
  };
  tables.forEach((t, ti) => {
    const rows = [...t.rows];
    const headerRows = [];
    for (const r of rows) {
      if (r.parentElement.tagName === 'THEAD' || [...r.cells].every(c => c.tagName === 'TH')) headerRows.push(r); else break;
    }
    const bodyRows = rows.slice(headerRows.length);
    const ncols = Math.max(...rows.map(r => [...r.cells].reduce((a, c) => a + (c.colSpan || 1), 0)));
    const sc = scroller(t);
    const avail = sc ? sc.el.clientWidth : t.parentElement.clientWidth;
    const tr0 = bodyRows[0] || rows[0];
    const stacked = getComputedStyle(tr0).display !== 'table-row' || getComputedStyle(tr0.cells[0]).display !== 'table-cell';
    const tRect = t.getBoundingClientRect();
    const firstCell = (bodyRows[0] || rows[0]).cells[0];
    const pos = getComputedStyle(firstCell).position;
    const headerText = (headerRows[0] ? [...headerRows[0].cells] : []).map(c => c.innerText.trim());
    const cells = [];
    const ruled = el => ['borderBottomWidth', 'borderTopWidth'].some(k => parseFloat(getComputedStyle(el)[k]) > 0);
    const sepBorder = ruled(firstCell) || ruled(tr0);
    const bg = r => r ? getComputedStyle(r).backgroundColor + '/' + getComputedStyle(r.cells[0]).backgroundColor : '';
    const zebra = bodyRows.length > 2 && bg(bodyRows[0]) !== bg(bodyRows[1]);
    rows.forEach((r, ri) => {
      const isHead = ri < headerRows.length;
      let col = 0;
      [...r.cells].forEach(c => {
        col += 1;
        const cs = getComputedStyle(c);
        const rect = c.getBoundingClientRect();
        const lh = lineHeight(c);
        cells.push({
          row: isHead ? 0 : ri - headerRows.length + 1, col, head: isHead,
          text: c.innerText.trim(), width: rect.width,
          lines: Math.round(contentHeight(c) / lh * 10) / 10,
          align: cs.textAlign, tabular: cs.fontVariantNumeric.includes('tabular') || /mono/i.test(cs.fontFamily),
          links: [...c.querySelectorAll('a')].map(a => ({ text: a.innerText.trim(), href: a.getAttribute('href') || '' })),
          codeBreaks: [...c.querySelectorAll('code, kbd, samp, tt')].flatMap(codeBreaks),
        });
        col += (c.colSpan || 1) - 1;
      });
    });
    out.push({
      index: ti + 1, ncols, avail, tableWidth: tRect.width, right: tRect.right, viewport: innerWidth,
      scroll: sc ? { scrolls: sc.scrolls, clipped: !!sc.clipped, kind: sc.kind } : null,
      stacked, stickyFirst: pos === 'sticky' || pos === 'fixed', headerText,
      bodyRows: bodyRows.length, ruled: sepBorder || zebra, cells,
    });
  });
  return out;
}

function judge(src, tables, width) {
  for (const T of tables) {
    const hdr = c => T.headerText[c - 1] || '';
    const budget = budgetFor(T.avail);
    const scrollable = !!T.scroll && T.scroll.kind === 'scroll';
    const scrolls = scrollable && T.scroll.scrolls;
    const squeezed = !T.stacked && !scrolls; // laid out as a grid, every column forced into the width
    const phone = width < PHONE_PX;
    // Width and layout
    if (!T.stacked) {
      if (T.right > T.viewport + 1 && !scrolls) hit(src, T.index, 0, 0, '', 'FAIL', 'overflow-unscrolled', `table ${Math.round(T.tableWidth)} px in ${T.viewport} px window`, width);
      else if (T.scroll && T.scroll.clipped) hit(src, T.index, 0, 0, '', 'FAIL', 'overflow-unscrolled', 'clipped by overflow:hidden', width);
      // Over budget is fine only in a scroll container with a sticky first column.
      if (!phone && T.ncols > budget && !scrolls && !(scrollable && T.stickyFirst)) {
        hit(src, T.index, 0, 0, '', 'FAIL', 'column-budget', `${T.ncols} columns in ${Math.round(T.avail)} px (budget ${budget})`, width);
      }
      if (scrolls && !T.stickyFirst) hit(src, T.index, 0, 0, '', 'WARN', 'no-sticky-column', `scrolls ${Math.round(T.tableWidth)} px in ${Math.round(T.avail)} px`, width);
    }
    // Row height: one hit per row, at its tallest cell. On a phone a squeezed table is judged as a whole.
    if (squeezed) {
      const tallest = new Map();
      for (const c of T.cells) if (!c.head && (!tallest.has(c.row) || c.lines > tallest.get(c.row).lines)) tallest.set(c.row, c);
      if (phone) {
        const worst = Math.max(0, ...[...tallest.values()].map(c => c.lines));
        const narrow = T.cells.some(c => c.width < MIN_COL_PX && c.lines > 1.5 && c.text);
        if (T.ncols > budget && (worst > LINES_WARN || narrow)) {
          hit(src, T.index, 0, 0, '', 'FAIL', 'phone-layout', `${T.ncols} columns in ${Math.round(T.avail)} px, rows up to ${Math.round(worst)} lines`, width);
        }
      } else {
        for (const c of tallest.values()) {
          if (c.lines > LINES_FAIL) hit(src, T.index, c.row, c.col, hdr(c.col), 'FAIL', 'row-height', `${Math.round(c.lines)} lines: ${clip(c.text, 36)}`, width);
          else if (c.lines > LINES_WARN) hit(src, T.index, c.row, c.col, hdr(c.col), 'WARN', 'row-height', `${Math.round(c.lines)} lines: ${clip(c.text, 36)}`, width);
        }
      }
    }
    for (const c of T.cells) {
      if (squeezed && !phone) {
        if (c.width < MIN_COL_PX && c.lines > 1.5 && c.text) hit(src, T.index, c.row, c.col, hdr(c.col), 'WARN', 'narrow-column', `${Math.round(c.width)} px wide`, width);
        if (c.head && c.text && c.lines > 1.5) hit(src, T.index, 0, c.col, c.text, 'WARN', 'header-wrap', `${clip(c.text, 30)} wraps to ${Math.round(c.lines)} lines`, width);
      }
      for (const b of c.codeBreaks) hit(src, T.index, c.row, c.col, hdr(c.col), 'FAIL', 'code-break', `${clip(b.token, 40)} broken at ${b.at.map(x => '"' + x + '"').join(', ')}`, width);
    }
    if (width !== widths[0]) continue;
    // Content rules: the same at every width, so judged once.
    for (const c of T.cells) {
      if (c.head) { if (words(c.text) > HEADER_WORDS) hit(src, T.index, 0, c.col, c.text, 'WARN', 'header-wrap', clip(c.text)); continue; }
      const w = words(c.text);
      if (w > WORDS_FAIL) hit(src, T.index, c.row, c.col, hdr(c.col), 'FAIL', 'cell-words', `${w} words: ${clip(c.text)}`);
      else if (w > WORDS_WARN) hit(src, T.index, c.row, c.col, hdr(c.col), 'WARN', 'cell-words', `${w} words: ${clip(c.text)}`);
      if (BACKREF.test(c.text) || DITTO.test(c.text)) hit(src, T.index, c.row, c.col, hdr(c.col), 'FAIL', 'back-reference', clip(c.text));
      for (const l of c.links) if (l.text && (l.text === l.href || RAWLINK(l.text))) hit(src, T.index, c.row, c.col, hdr(c.col), 'WARN', 'link-text', clip(l.text));
    }
    const cols = Math.max(...T.cells.map(c => c.col));
    for (let k = 1; k <= cols; k++) {
      const body = T.cells.filter(c => !c.head && c.col === k);
      if (!body.length) continue;
      if (body.every(c => c.text === '' || /^[-–—]$/.test(c.text))) hit(src, T.index, 0, k, hdr(k), 'FAIL', 'empty-column', hdr(k) || '(no header)');
      const nums = body.filter(c => NUMERIC.test(c.text));
      if (nums.length >= 2 && nums.length >= body.length * 0.8) {
        if (nums.some(c => !/right|end/.test(c.align) || !c.tabular)) hit(src, T.index, 0, k, hdr(k), 'WARN', 'number-align', `${hdr(k) || 'column ' + k}: ${nums.slice(0, 3).map(c => c.text).join(', ')}`);
        const units = nums.map(c => (c.text.match(NUMERIC) || [])[1]).filter(Boolean);
        if (units.length === nums.length && new Set(units).size === 1) hit(src, T.index, 0, k, hdr(k), 'WARN', 'unit-in-cells', `every cell ends in "${units[0]}"`);
      }
    }
    if (T.bodyRows > 6 && !T.ruled) hit(src, T.index, 0, 0, '', 'WARN', 'no-row-separation', `${T.bodyRows} rows`);
  }
}

async function checkPages(pages) {
  const { launch, closeFast } = await import(pathToFileURL(path.join(path.dirname(new URL(import.meta.url).pathname), 'pw.mjs')).href);
  const browser = await launch();
  try {
    for (const src of pages) {
      const url = /^https?:\/\//.test(src) ? src : pathToFileURL(path.resolve(src)).href;
      if (!/^https?:/.test(src) && !fs.existsSync(src)) { console.log(`check-tables: ${src}: no such file`); process.exitCode = 2; continue; }
      const page = await browser.newPage({ viewport: { width: widths[0], height: 900 } });
      await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
      for (const w of widths) {
        await page.setViewportSize({ width: w, height: 900 });
        await page.waitForTimeout(150);
        judge(src, await page.evaluate(measure, {}), w);
      }
      await page.close();
    }
  } finally {
    await closeFast(browser);
  }
}

const md = inputs.filter(f => /\.(md|markdown)$/i.test(f));
const pages = inputs.filter(f => !md.includes(f));
for (const f of md) {
  if (!fs.existsSync(f)) { console.log(`check-tables: ${f}: no such file`); process.exit(2); }
  checkMarkdown(f);
}
if (pages.length) await checkPages(pages);

// ---------- report ----------
const PER_GROUP = showAll ? Infinity : 3, WARN_MAX = showAll ? Infinity : 10;
const order = h => [h.src, String(h.t).padStart(4), h.sev === 'FAIL' ? 0 : 1, h.rule, String(h.row).padStart(4), String(h.col).padStart(4)].join('|');
hits.sort((a, b) => order(a) < order(b) ? -1 : 1);
const groups = new Map();
let warnShown = 0, warnCut = 0;
for (const h of hits) {
  const g = `${h.src}|${h.t}|${h.rule}`;
  const n = (groups.get(g) || 0) + 1; groups.set(g, n);
  if (n > PER_GROUP) continue;
  if (h.sev === 'WARN' && ++warnShown > WARN_MAX) { warnCut++; continue; }
  const where = `${h.src} table ${h.t}` + (h.row || h.col ? ` row ${h.row} col ${h.col}` : '') + (h.header ? ` (${clip(h.header, 24)})` : '');
  const at = h.widths.length ? ` [${h.widths.join(',')} px]` : '';
  console.log(`${where}: ${h.sev} ${h.rule} "${h.match}" -> ${RULES[h.rule].split(':').slice(1).join(':').trim()}${at}`);
}
for (const [g, n] of groups) if (n > PER_GROUP) {
  const [src, t, rule] = g.split('|');
  console.log(`${src} table ${t}: ${n - PER_GROUP} more ${rule} hits`);
}
if (warnCut) console.log(`check-tables: ${warnCut} more WARN lines not shown`);
const fails = hits.filter(h => h.sev === 'FAIL').length, warns = hits.length - fails;
const tablesHit = new Set(hits.map(h => h.table)).size;
console.log(fails || warns ? `check-tables: ${fails} FAIL, ${warns} WARN in ${tablesHit} table(s)` : 'check-tables: PASS');
if (fails) process.exitCode = 1;
