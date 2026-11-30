// Deterministic layout of the atlas. Input: the session, the live map (during the conversation) or the results
// map (after the first read), and the funder's in-progress marks. Output: positioned nodes and links in world units.
// Positions depend only on the data, so the map does not jump when the same data arrives again.
import { wrapText, clampLines, DISPUTED, money, textWidth } from './util.js';

export const BANDS = [
  { id: 'words', x: 0, w: 316, n: 1, title: 'Your words', sub: '' },
  { id: 'tm', x: 412, w: 214, n: 2, title: 'Threat models', sub: '' },
  { id: 'steps', x: 712, w: 280, n: 3, title: 'Steps', sub: '' },
  { id: 'options', x: 1176, w: 320, n: 4, title: 'Funding options', sub: '' },
];
const B = Object.fromEntries(BANDS.map((b) => [b.id, b]));
export const WORLD_W = B.options.x + B.options.w;

export const FONT = {
  word: '400 16.5px "Newsreader Variable", Georgia, serif',
  label: '600 14px "Inter Variable", system-ui, sans-serif',
  step: '500 13px "Inter Variable", system-ui, sans-serif',
  ownStep: '400 14.5px "Newsreader Variable", Georgia, serif',
  opt: '600 13.5px "Inter Variable", system-ui, sans-serif',
  read: 'italic 400 15px "Newsreader Variable", Georgia, serif',
  gap: '600 13px "Inter Variable", system-ui, sans-serif',
};
const WORD_KINDS = ['goal', 'worry', 'crux', 'crux_reason', 'past_grants', 'grant_size', 'budget', 'constraints', 'correction'];
const GROUP = { goal: 'goal', worry: 'worry', crux: 'crux', crux_reason: 'crux', past_grants: 'past', grant_size: 'money', budget: 'money', constraints: 'money', correction: 'money' };
export const GROUP_LABEL = { goal: 'Aim', worry: 'Story', crux: 'On the steps', past: 'Past grants', money: 'Money' };

const STATUS_ORDER = { confirmed: 0, partly: 1, candidate: 2, inferred_unconfirmed: 3 };

/**
 * @param {object} p
 *  session, base ({nodes, edges} from live-map or results.map), results (or null), statuses (confirm marks),
 *  focus ({template, step} of the live crux), lens, showFailed, decisions (by id), compare (first-read comparison)
 */
export function layout(p) {
  const { session, base, results } = p;
  const nodes = [];
  const links = [];
  const byId = {};
  const put = (n) => { nodes.push(n); byId[n.id] = n; return n; };

  // ---------- band 0: the funder's words, verbatim, in conversation order ----------
  let y = 0;
  let lastGroup = null;
  for (const st of session.statements.filter((x) => WORD_KINDS.includes(x.kind))) {
    const g = GROUP[st.kind];
    if (g !== lastGroup) {
      put({ id: `h:${g}:${st.id}`, kind: 'heading', band: 'words', x: B.words.x, y, w: B.words.w, h: 22, text: GROUP_LABEL[g] });
      y += 26;
      lastGroup = g;
    }
    const lines = wrapText(st.text, FONT.word, B.words.w - 40);
    const h = 40 + lines.length * 23 + 12;
    put({ id: `b:${st.id}`, kind: 'word', band: 'words', x: B.words.x, y, w: B.words.w, h, lines, st });
    y += h + 12;
  }
  const wordsBottom = y;

  // ---------- band 1 and 2: threat models and their steps ----------
  const tms = base.nodes.filter((n) => n.kind === 'template').map((n) => {
    const mark = p.statuses?.[n.template];
    let status = n.status;
    if (n.status === 'candidate' && mark) status = { fits: 'confirmed', partly: 'partly', no: 'rejected' }[mark] || status;
    return { ...n, status, mark, baseStatus: n.status };
  });
  // Barycentre of the words each threat model rests on, to keep lines from crossing.
  const bary = (tid) => {
    const ys = base.edges.filter((e) => e.to === `t:${tid}` && byId[e.from]).map((e) => byId[e.from].y + byId[e.from].h / 2);
    return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : 1e6;
  };
  // order by the status the server holds, so marking a candidate in the dock does not make the cards swap places
  tms.sort((a, b) => (STATUS_ORDER[a.baseStatus] ?? 4) - (STATUS_ORDER[b.baseStatus] ?? 4) || (b.score ?? 0) - (a.score ?? 0) || bary(a.template) - bary(b.template) || a.template.localeCompare(b.template));
  const stepsOf = (tid) => base.nodes.filter((n) => n.kind === 'step' && n.template === tid);

  let ty = 0;
  const groups = [];
  for (const t of tms) {
    const steps = stepsOf(t.template);
    const nameLines = wrapText(t.text, FONT.label, B.tm.w - 30);
    const th = 44 + nameLines.length * 18 + 12;
    // steps
    const stepNodes = [];
    let sy = ty;
    for (const s of steps) {
      const isFocus = p.focus && p.focus.template === s.template && p.focus.step === s.step;
      // the funder's own chain is their sentences: show them whole, in the face used for their words
      const own = s.template === 'own-chain';
      const lines = wrapText(own ? s.description || s.text : s.text, own ? FONT.ownStep : FONT.step, B.steps.w - 48);
      const disputed = DISPUTED.has(s.state);
      const hasState = (s.state && s.state !== 'unanswered') || (results?.gaps || []).some((g) => `s:${g.template}:${g.step}` === s.id);
      let h = 14 + lines.length * 17 + (hasState || isFocus ? 18 : 0) + 12;
      if (isFocus) h += 58; // room for the two routes of the fork
      h = Math.max(h, 44);
      const labelW = Math.max(...lines.map((l) => textWidth(l, own ? FONT.ownStep : FONT.step)));
      const sn = put({ id: s.id, kind: 'step', band: 'steps', x: B.steps.x, y: sy, w: B.steps.w, h, lines, labelW, own, data: s, template: s.template, disputed, focus: isFocus });
      stepNodes.push(sn);
      sy += h + 6;
    }
    const groupH = Math.max(th, sy - ty - 6);
    const tnode = put({ id: t.id, kind: 'template', band: 'tm', x: B.tm.x, y: ty + Math.max(0, (Math.min(groupH, 260) - th) / 2), w: B.tm.w, h: th, lines: nameLines, data: t, template: t.template, steps: stepNodes });
    // the transit line through the stations
    if (stepNodes.length) links.push({ id: `line:${t.template}`, kind: 'line', from: t.id, template: t.template, stations: stepNodes.map((s) => s.id) });
    groups.push({ tnode, steps: stepNodes, top: ty, origTop: ty, h: groupH });
    ty += groupH + 40;
  }

  // Mark the exact phrases each threat model rests on, inside the funder's own cards (positions per line).
  for (const e of base.edges) {
    const wn = byId[e.from];
    if (e.kind !== 'matched' || !wn || wn.kind !== 'word' || !byId[e.to]) continue;
    const joined = wn.lines.join(' ').toLowerCase();
    const starts = [];
    let acc = 0;
    for (const l of wn.lines) { starts.push(acc); acc += l.length + 1; }
    wn.marks ||= [];
    for (const ph of e.phrases || []) {
      const needle = String(ph).toLowerCase().replace(/\s+/g, ' ').trim();
      if (!needle) continue;
      let at = joined.indexOf(needle);
      while (at >= 0) {
        const end = at + needle.length;
        wn.lines.forEach((line, li) => {
          const a = Math.max(at, starts[li]), b = Math.min(end, starts[li] + line.length);
          if (a < b) {
            const pre = line.slice(0, a - starts[li]), seg = line.slice(a - starts[li], b - starts[li]);
            wn.marks.push({ li, x: textWidth(pre, FONT.word), w: textWidth(seg, FONT.word), template: byId[e.to].template });
          }
        });
        at = joined.indexOf(needle, end);
      }
    }
  }

  // edges from words to threat models and to steps
  for (const e of base.edges) {
    if (!byId[e.from] || !byId[e.to]) continue;
    if (e.kind === 'matched' || e.kind === 'own') links.push({ id: `${e.from}>${e.to}`, kind: e.kind, from: e.from, to: e.to, phrases: e.phrases || [], template: byId[e.to].template });
    if (e.kind === 'position') links.push({ id: `${e.from}>${e.to}`, kind: 'position', from: e.from, to: e.to, template: byId[e.to].template });
  }

  // ---------- band 3: options (or sealed ground before the first read) ----------
  let oy = 0;
  if (!results) {
    const h = Math.max(260, Math.min(520, Math.max(wordsBottom, ty) - 40));
    put({ id: 'sealed', kind: 'sealed', band: 'options', x: B.options.x, y: 0, w: B.options.w, h, stage: session.stage });
  } else {
    const cmp = results.comparison;
    if (cmp) {
      const lines = wrapText(cmp.first_read.text, FONT.read, B.options.w - 40); // the funder's words: never cut
      const names = (arr) => arr.map((x) => x.name).join(', ');
      const rows = [
        ['Both', cmp.agree.length ? names(cmp.agree) : 'none in common', 'both'],
        ['Tool adds', cmp.tool_only.length ? names(cmp.tool_only) : 'nothing new', 'tool'],
        ['Only you', cmp.funder_only.length ? names(cmp.funder_only) : 'nothing', 'you'],
      ].map(([k, v, cls]) => ({ k, cls, lines: clampLines(wrapText(v, '500 12px "Inter Variable", sans-serif', B.options.w - 112), 2) }));
      const rowsH = rows.reduce((a, r) => a + r.lines.length * 16 + 6, 0);
      const h = 58 + lines.length * 21 + 18 + rowsH + 12;
      put({ id: 'firstread', kind: 'firstread', band: 'options', x: B.options.x, y: 0, w: B.options.w, h, lines, rows, cmp });
      oy = h + 28;
    }
    if (results.fallback_used) {
      const lines = wrapText('Nothing that fits passed the quality gate. Below: possibly low quality, but the only close matches.', '500 12.5px "Inter Variable", sans-serif', B.options.w - 40);
      const h = 40 + lines.length * 17 + 14;
      put({ id: 'fallback', kind: 'warn', band: 'options', x: B.options.x, y: oy, w: B.options.w, h, lines });
      oy += h + 20;
    }
    const items = [];
    const shortlist = results.shortlist || [];
    shortlist.forEach((r, i) => items.push({ r, rank: i + 1, failedList: false }));
    if (p.showFailed !== false && !results.fallback_used) (results.gate_failed_close || []).filter((r, i) => i < 6 || r.opportunity.private).forEach((r, i) => items.push({ r, rank: null, failedIndex: i + 1, failedList: true }));
    // Everything that will sit in the options band, with its height and the steps it hangs from.
    const entries = [];
    for (const it of items) {
      const paths = [];
      const seen = new Set();
      for (const pth of it.r.fit.paths) {
        const sid = `s:${pth.template}:${pth.step}`;
        if (!byId[sid] || seen.has(sid)) continue;
        seen.add(sid);
        paths.push({ sid, w: pth.contrib ?? pth.score ?? 0.5, pth });
      }
      const best = paths.reduce((m, x) => (!m || x.w > m.w ? x : m), null);
      const lines = clampLines(wrapText(it.r.opportunity.title, FONT.opt, B.options.w - 72), 2);
      const sm = optionSummary(it.r);
      const named = (results.comparison?.named || []).some((x) => x.id === it.r.id);
      const flags = [];
      // short marks on the card; the full reason is one hover away (and in the option sheet)
      if (it.r.fallback) flags.push(['fb', 'possibly low quality', 'Failed the quality gate: possibly low quality, but the only close match']);
      else if (it.r.gate.passed) {
        const sig = it.r.gate.verified_signals || [];
        if (!sig.length && it.r.gate.little_public_record) flags.push(['lpr', 'record waived', 'Passes on an exception: track record waived for a small first ask (little public record)']);
        else if (sig.length && sig.every((v) => /tool research/i.test(v.kind || ''))) flags.push(['res', 'tool research', 'Track record from tool research only, not verified']);
      }
      if (it.r.fit.score < 0.6) flags.push(['loose', 'loose fit', 'Fit below 60']);
      if (it.r.opportunity.private) flags.push(['priv', 'your data · local', 'From your own uploads; stays on this machine']);
      if (named) flags.push(['fr', 'in first read', 'You named this in your first read']);
      // flags share a line while they fit the card, otherwise each takes its own line
      // the first row starts with the ask; flags join it while they fit
      const flagRows = [[['ask', sm.ask, 'Ask from the platform listing']]];
      for (const f of flags) {
        const last = flagRows.at(-1);
        const tryW = textWidth(`${last.map((x) => x[1]).join(' · ')} · ${f[1]}`, '650 11.5px "Inter Variable", sans-serif');
        if (tryW <= B.options.w - 14 - 56) last.push(f); else flagRows.push([f]);
      }
      entries.push({ kind: 'option', it, paths, best, lines, flags: flagRows, gateBasis: flags.find((f) => f[0] === 'lpr' || f[0] === 'res')?.[0] || null, h: 16 + lines.length * 18 + 54 + (flagRows.length - 1) * 17 });
    }
    for (const g of results.gaps || []) {
      const sid = `s:${g.template}:${g.step}`;
      if (!byId[sid]) continue;
      const lines = clampLines(wrapText(g.title, FONT.gap, B.options.w - 54), 2);
      entries.push({ kind: 'gap', g, sid, best: { sid }, lines, h: 46 + lines.length * 17 + 30 });
    }
    // Group the options band by the station each option mainly serves, in the order of the stations. One
    // bundled route runs from each station to its group; single routes appear only when something is
    // highlighted. Stations stay compact, so every threat model fits on screen at once.
    const centre = (sid) => byId[sid].y + byId[sid].h / 2;
    const bySid = new Map();
    for (const e of entries) {
      const sid = e.it?.failedList ? 'failed' : e.best?.sid || 'none';
      if (!bySid.has(sid)) bySid.set(sid, []);
      bySid.get(sid).push(e);
    }
    const rankKey = (k) => (k === 'failed' ? 2e9 : k === 'none' ? 1e9 : centre(k));
    const order = [...bySid.keys()].sort((x, y) => rankKey(x) - rankKey(y));
    let cursor = oy;
    for (const sid of order) {
      const all = bySid.get(sid).sort((x, y) => (x.kind === 'gap' ? 1 : y.kind === 'gap' ? -1 : 0) || (x.it?.rank ?? 999) - (y.it?.rank ?? 999) || (x.it?.failedIndex ?? 0) - (y.it?.failedIndex ?? 0));
      const opts = all.filter((e) => e.kind === 'option');
      // keep every route in view: show the first three options of each, the rest one click away (the shortlist has all)
      const CAP = 3;
      const open = p.expanded?.has(`x:${sid}`) || opts.length <= CAP + 1;
      const shown = open ? opts : opts.filter((e, i) => i < CAP || p.always?.has(e.it.r.id));
      const hidden = opts.length - shown.length;
      const list = [...shown, ...all.filter((e) => e.kind === 'gap')];
      const passing = opts.filter((e) => e.it.r.gate.passed).length;
      const gapHere = all.find((e) => e.kind === 'gap')?.g || null;
      const step = byId[sid];
      // the group starts level with its station if there is room, otherwise right after the previous group
      const top = Math.max(cursor, step ? centre(sid) - 17 : cursor);
      const label = sid === 'failed' ? 'Close fits that failed the quality gate' : step ? `Via “${step.own ? step.data.description || step.data.text : step.data.text}”` : 'Other options';
      const tlines = step?.own ? wrapText(label, '650 12px "Inter Variable", sans-serif', B.options.w - 24) : clampLines(wrapText(label, '650 12px "Inter Variable", sans-serif', B.options.w - 24), 2);
      const th = 14 + tlines.length * 16 + 18;
      const tn = put({ id: `x:${sid}`, kind: 'terminal', band: 'options', x: B.options.x, y: top, w: B.options.w, h: th, lines: tlines, sid, template: step?.template, count: opts.length, passing, gapHere, gapCount: all.filter((e) => e.kind === 'gap').length, failedGroup: sid === 'failed' });
      if (step) links.push({ id: `${sid}>${tn.id}`, kind: 'bundle', from: sid, to: tn.id, template: step.template, count: opts.length, passing, gapHere });
      let y = top + th + 8;
      for (const e of list) {
        if (e.kind === 'option') {
          const r = e.it.r;
          const n = put({ id: `o:${r.id}`, kind: 'option', band: 'options', x: B.options.x + 14, y, w: B.options.w - 14, h: e.h, lines: e.lines, flags: e.flags, gateBasis: e.gateBasis, r, rank: e.it.rank, failedList: e.it.failedList, passed: r.gate.passed, fallback: !!r.fallback, group: tn.id });
          // the sealed first read is linked to the options it agrees with (same kind of work, or named)
          const cmpR = results.comparison;
          if (cmpR && byId.firstread && (cmpR.agree.some((a) => a.id === r.fit.paths[0]?.intervention) || cmpR.named.some((x) => x.id === r.id))) links.push({ id: `firstread>${n.id}`, kind: 'fr', from: 'firstread', to: n.id, template: byId[e.best?.sid]?.template });
          for (const pth of e.paths) links.push({ id: `${pth.sid}>${n.id}`, kind: 'addresses', from: pth.sid, to: n.id, weight: pth.w, passed: r.gate.passed, template: byId[pth.sid].template, intervention: pth.pth.intervention_name, primary: pth === e.best });
        } else {
          const g = e.g;
          const n = put({ id: `g:${g.template}:${g.step}:${results.gaps.indexOf(g)}`, kind: 'gap', band: 'options', x: B.options.x + 14, y, w: B.options.w - 14, h: e.h, lines: e.lines, g, gapIndex: results.gaps.indexOf(g), group: tn.id });
          links.push({ id: `${e.sid}>${n.id}`, kind: 'gap', from: e.sid, to: n.id, template: byId[e.sid].template });
        }
        y += e.h + 8;
        if (e.kind === 'option' && e === shown[shown.length - 1] && (hidden || (open && opts.length > CAP + 1))) {
          const mn = put({ id: `m:${sid}`, kind: 'more', band: 'options', x: B.options.x + 14, y, w: B.options.w - 14, h: 30, group: tn.id, hidden, open, total: opts.length });
          void mn;
          y += 30 + 8;
        }
      }
      cursor = y + 22;
    }
  }

  // extent
  let maxY = 0;
  for (const n of nodes) maxY = Math.max(maxY, n.y + n.h);
  return { nodes, links, byId, extent: { x: -24, y: -64, w: WORLD_W + 48, h: maxY + 100 } };
}

/** Everything connected to a node, walking left and right along the links (for highlighting paths). */
export function connected(L, id) {
  const ns = new Set([id]);
  const ls = new Set();
  const adj = (dir) => {
    const frontier = [id];
    const seen = new Set([id]);
    while (frontier.length) {
      const cur = frontier.pop();
      for (const l of L.links) {
        if (l.kind === 'line') {
          // a threat model's line connects the template node to every station on it
          const members = [l.from, ...l.stations];
          if (members.includes(cur)) {
            ls.add(l.id);
            if (cur === l.from && dir === 'down') for (const s of l.stations) if (!seen.has(s)) { seen.add(s); ns.add(s); frontier.push(s); }
            if (cur !== l.from && dir === 'up' && !seen.has(l.from)) { seen.add(l.from); ns.add(l.from); frontier.push(l.from); }
          }
          continue;
        }
        const [a, b] = dir === 'down' ? [l.from, l.to] : [l.to, l.from];
        if (a === cur) { ls.add(l.id); if (!seen.has(b)) { seen.add(b); ns.add(b); frontier.push(b); } }
      }
    }
  };
  adj('down'); adj('up');
  return { nodes: ns, links: ls };
}

export function optionSummary(r) {
  const o = r.opportunity;
  const s = o.signals || {};
  const verified = [...(s.prior_grants || []), ...(s.platform_funding || []), ...(s.endorsements || [])].filter((v) => v.status === 'verified').length;
  const tally = r.research?.claims?.tally || {};
  const supported = (tally.supported || 0) + (tally['partly supported'] || 0);
  const checked = Object.values(tally).reduce((a, b) => a + b, 0);
  const claimed = Math.max(0, checked - supported) || (checked ? 0 : (o.claims || []).filter((c) => c.text).length);
  const ask = o.amount?.min && o.amount?.ideal && o.amount.ideal !== o.amount.min ? `${money(o.amount.min)}–${money(o.amount.ideal)}` : money(o.amount?.min ?? o.amount?.ideal);
  return { verified, supported, claimed, contradicted: tally.contradicted || 0, ask };
}
