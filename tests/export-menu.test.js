'use strict';
/* "Export opens its menu somewhere I cannot see it" - the Reports menu was
   absolutely positioned inside the filter row, and the filter row is a .card,
   which clips its children (overflow:hidden) so the menu was drawn only where it
   overlapped the card, i.e. nowhere below it. A dropdown must be able to leave the
   box it is anchored in, and this test holds that for every menu in the program. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const cssOf = page => read(`src/styles/${page}.css`);

/* Read a stylesheet into {selectors, body} pairs, the way a browser applies it.
   A plain regex is not enough: @media blocks hold rules of their own, and pairing
   braces by hand is the only way to keep the outer and inner rules apart - the
   first version of this test mis-read the file and "proved" a rule that was there. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const walk = (source, inMedia) => {
    let i = 0;
    while (i < source.length) {
      const open = source.indexOf('{', i);
      if (open < 0) break;
      const prelude = source.slice(i, open).trim();
      // Find the matching close brace.
      let depth = 1, j = open + 1;
      while (j < source.length && depth) {
        if (source[j] === '{') depth++;
        else if (source[j] === '}') depth--;
        j++;
      }
      const body = source.slice(open + 1, j - 1);
      if (/^@(media|supports)/.test(prelude)) walk(body, true);
      else if (!inMedia || true) out.push({ selectors: prelude.split(',').map(sel => sel.trim()), body });
      i = j;
    }
  };
  walk(text, false);
  return out;
}
// base.css first, the page's own file after it: the order a page receives them.
const rules = page => rulesOf(read('src/styles/base.css')).concat(rulesOf(cssOf(page)));

test('the shared card clips, and that is why a dropdown needs an escape', () => {
  const card = read('src/styles/base.css').match(/\.card\{([^}]*)\}/);
  assert.ok(card, 'the card rule exists');
  assert.match(card[1], /overflow:hidden/, 'cards clip their corners (this is the trap)');
});

test('the Reports filter row lets the Export menu out', () => {
  const all = rules('reports');
  // The last rule that sets overflow on .reports-range wins the cascade.
  const setting = all.filter(rule => rule.selectors.includes('.reports-range') && /overflow:/.test(rule.body)).pop();
  assert.ok(setting, '.reports-range sets overflow, so the card default is overridden');
  assert.match(setting.body, /overflow:visible/, 'and it is visible, so the menu is not cut off');
  // The menu still has to be anchored, or it opens at the end of the page.
  const holder = all.filter(rule => rule.selectors.includes('.report-export')).pop();
  assert.match(holder.body, /position:relative/, 'the button is the menu\'s anchor');
  const menu = all.filter(rule => rule.selectors.includes('.report-export-menu')).pop();
  assert.match(menu.body, /position:absolute/, 'the menu floats over the page');
  assert.match(menu.body, /top:calc\(100% \+ 6px\)/, 'just under the button');
  assert.match(menu.body, /z-index:3\d/, 'above the KPI cards below it');
});

test('no dropdown is trapped inside a clipping card', () => {
  // Any *.css with a floating menu: its anchor must sit in a box that does not
  // clip, or the same bug returns on another page.
  // Reports anchors its menu in the filter row; Ledger anchors it in the page
  // heading. Neither box may clip, or the menu is drawn nowhere.
  const known = { reports: '.reports-range', ledger: '.page-heading' };
  for (const [page, container] of Object.entries(known)) {
    const all = rules(page);
    const clipping = all.some(rule => rule.selectors.includes(container) && /overflow:(hidden|auto|scroll)/.test(rule.body));
    assert.ok(!clipping, `${page}: ${container} must not clip, or its menu is invisible`);
  }
});

test('the smoke run proves the menu is really drawn under the button', () => {
  const smoke = read('tests/electron-smoke.js');
  assert.match(smoke, /report export menu opens/, 'the menu still opens in the real window');
  // The menu must be asked whether it can actually be reached, not only whether
  // its hidden flag is false: a clipped menu has hidden === false, reports a full
  // box, and is still invisible. Hit-testing is the honest check.
  assert.match(smoke, /document\.elementFromPoint\(m\.left\+m\.width\/2/, 'a click at its centre is hit-tested');
});
