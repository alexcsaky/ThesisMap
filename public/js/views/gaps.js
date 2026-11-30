// Gaps: steps in the funder's threat models with too little gate-passing work, each with a starting-point plan,
// evidence on whether it really is a gap, suggested people (public sources only), an RFP draft and the private talent slot.
import { $, $$, esc, money, moneyFull, num, plural, emptyState, link, srcLink, privateBadge, copyText, stanceLabel, british } from '../util.js';
import { icon } from '../icons.js';
import { api, sid, getResults, getOverview } from '../api.js';
import { href, toast } from '../shell.js';

// Each level says what the literature and grant search outside the open listings found (see "Is it really a gap?").
const LEVEL = {
  'likely gap': { label: 'Likely gap', cls: 'warn', ic: 'flag', tip: 'Little recent work or funding of this kind found outside the open listings either.' },
  'partly covered': { label: 'Some work outside listings', cls: 'neutral', ic: 'layers', tip: 'Missing from the open listings, but some recent papers or public grants of this kind exist outside them; check whether they address this step.' },
  'active elsewhere': { label: 'Much work outside listings', cls: 'neutral', ic: 'layers', tip: 'Missing from the open listings, but plenty of recent work or funding of this kind exists outside them.' },
  unchecked: { label: 'Outside not checked', cls: 'neutral', ic: 'question', tip: 'The literature and grant search has not been run for this gap.' },
};
const levelBadge = (l) => { const x = LEVEL[l] || { label: l || 'Unclear', cls: 'neutral', ic: 'question' }; return `<span class="badge ${x.cls}"${x.tip ? ` title="${esc(x.tip)}"` : ''}>${icon(x.ic)}${esc(x.label)}</span>`; };
const YOU = { agree: 'You agree', partly: 'You partly differ', depart: 'You differ', reject_framing: 'You reject the framing', emphasised: 'You agree, strongly', unanswered: 'Not asked', skipped: 'You skipped' };
const drafts = new Map(); // `${session}:${index}` -> rfp, kept while the app is open

/** Escape first, then allow **bold**, numbered lists and paragraphs. */
function rfpBody(text) {
  const blocks = String(text || '').split(/\n{2,}/);
  return blocks.map((b) => {
    const lines = b.split('\n');
    const inline = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
    const head = lines[0] && !/^\d+\.\s/.test(lines[0]) ? `<p>${inline(lines[0])}</p>` : '';
    const rest = head ? lines.slice(1) : lines;
    const items = rest.filter((l) => /^\d+\.\s/.test(l));
    const other = rest.filter((l) => l.trim() && !/^\d+\.\s/.test(l));
    return head + (items.length ? `<ol>${items.map((l) => `<li>${inline(l.replace(/^\d+\.\s*/, ''))}</li>`).join('')}</ol>` : '') + other.map((l) => `<p>${inline(l)}</p>`).join('');
  }).join('');
}

// Co-authors of one paper share a basis and a source: show them together, once.
function groupPeople(people) {
  const groups = [];
  for (const p of people) {
    const key = `${p.basis}|${p.source_url}`;
    const g = groups.find((x) => x.key === key);
    if (g) g.people.push(p); else groups.push({ key, basis: p.basis, source_url: p.source_url, kind: p.kind, people: [p] });
  }
  return groups;
}

export async function render(host, { query }) {
  const r = await getResults();
  const ov = await getOverview().catch(() => null);
  const onStep = (g) => ov?.split?.find((t) => t.id === g.template)?.steps?.find((st) => st.id === g.step) || null;
  const gaps = r?.gaps || [];
  const templates = [...new Set(gaps.map((g) => g.template_name))];
  host.innerHTML = `<div class="page-head">
      <div class="titles"><h1>Gaps</h1></div>
      <div class="actions"><a class="btn" href="${href('map')}">${icon('map')}Open map</a></div>
    </div>
    ${gaps.length ? `<div class="gp-layout">
      <nav class="gp-list" aria-label="Gaps">
        <div class="gp-list-head" title="${esc(`Across ${plural(templates.length, 'threat model')}`)}">${esc(plural(gaps.length, 'gap'))}</div>
        ${gaps.map((g, i) => `<button class="gp-item" type="button" data-i="${i}" aria-current="false">
          <span class="gp-item-k">${esc(g.template_name)}</span>
          <span class="gp-item-t">${esc(g.title)}</span>
          <span class="gp-item-m">${levelBadge(g.gap_level)}<span class="gp-supply" title="${esc(`Open options of this kind: ${num(g.supply_passing)} pass the gate, of ${num(g.supply_any)} in total`)}">${icon('shieldCheck')}Pass gate <b>${num(g.supply_passing)}</b> of ${num(g.supply_any)}</span></span>
        </button>`).join('')}
      </nav>
      <article class="card gp-detail" id="gp-detail" tabindex="-1" aria-live="polite"></article>
    </div>` : `<div class="card">${emptyState({ ic: 'gaps', title: 'No gaps: every step you weighted has gate-passing work.', actions: `<a class="btn" href="${href('pipeline')}">${icon('pipeline')}Open pipeline</a>` })}</div>`}`;
  if (!gaps.length) return undefined;

  const detail = $('#gp-detail', host);
  let current = -1;

  function show(i, { focus = false } = {}) {
    current = Math.max(0, Math.min(gaps.length - 1, Number(i) || 0));
    $$('.gp-item', host).forEach((b) => b.setAttribute('aria-current', String(Number(b.dataset.i) === current)));
    history.replaceState(null, '', href('gaps', null, current ? { i: current } : null));
    detail.innerHTML = detailHtml(gaps[current], current);
    wire(current);
    if (focus) {
      detail.focus({ preventScroll: true });
      if (window.matchMedia('(max-width: 1023px)').matches) detail.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
  }

  const lc = (t) => { const x = String(t || ''); return /^[A-Z]{2}/.test(x) ? x : x.charAt(0).toLowerCase() + x.slice(1); };
  function detailHtml(g, i) {
    const lit = g.literature;
    const rg = lit?.recent_grants;
    const draft = drafts.get(`${sid()}:${i}`);
    const st = onStep(g);
    const refList = (items, ic, meta) => `<ul class="gp-refs">${items.map((x) => `<li>${icon(ic)}<span>${link(x.url, x.title || x.name)}<span class="gp-ref-m">${meta(x)}</span></span></li>`).join('')}</ul>`;
    const sugg = '<span class="badge outline gp-sugg-b" title="A suggestion for you to check: public, professional information only, with its source. No contact details.">' + icon('question') + 'Suggestion</span>';
    return `
      <header class="gp-head">
        <div class="gp-crumbs"><span>${esc(g.template_name)}</span>${icon('chevronRight')}<span>${esc(g.step_label)}</span></div>
        <h2>${esc(g.title)}</h2>
        <div class="gp-head-meta">${levelBadge(g.gap_level)}<span class="badge outline">${esc(g.intervention_name)}</span><span class="gp-stance" title="${esc(g.template === 'own-chain' ? `A step in your own words: ${g.step_label}` : `Your stance on the standard argument for “${g.step_label}”`)}">${g.template === 'own-chain' ? `${icon('quote')}Your step` : `${icon('target')}${esc(YOU[g.step_state] || stanceLabel(g.step_state))}`}</span></div>
        <div class="gp-head-actions"><button class="btn primary" type="button" data-rfp>${icon('file')}${draft ? 'Show RFP' : 'Draft RFP'}</button><a class="btn" href="${href('map', null, { node: `s:${g.template}:${g.step}` })}">${icon('map')}Show on map</a></div>
      </header>

      <section class="gp-sec gp-why" aria-labelledby="gp-why-h" title="${esc(g.why_gap || '')}">
        <h3 id="gp-why-h" class="gp-figs-h">Open listings</h3>
        <div class="gp-figs">
          <div class="gp-fig" title="${esc(`Open options for ${lc(g.intervention_name)} that pass the gate`)}"><div class="gp-fig-v">${num(g.supply_passing)}</div><div class="gp-fig-l">this kind, pass gate</div></div>
          <div class="gp-fig" title="${esc(`Open options for ${lc(g.intervention_name)}, of any quality`)}"><div class="gp-fig-v">${num(g.supply_any)}</div><div class="gp-fig-l">this kind, any quality</div></div>
          ${st ? `<div class="gp-fig" title="Gate-passing options on this step through other kinds of work"><div class="gp-fig-v">${num(st.passing)}</div><div class="gp-fig-l">other listings on step</div></div>` : ''}
          <div class="gp-fig" title="How much this step weighs in your thesis: threat-model weight × step weight, from your answers (0 to 1)"><div class="gp-fig-v">×${esc(Number(g.demand).toFixed(2).replace(/\.?0+$/, '') || '0')}</div><div class="gp-fig-l">your weight</div></div>
        </div>
      </section>

      <details class="gp-sec gp-rfp-d" id="gp-rfp-sec" ${draft ? '' : 'hidden'}>
        <summary><h3 id="gp-rfp-h">Request for proposals</h3>${icon('chevronDown', 'gp-chev')}</summary>
        <div class="gp-rfp" data-rfp-out>${draft ? rfpHtml(draft) : ''}</div>
      </details>

      <section class="gp-sec" aria-labelledby="gp-plan-h">
        <div class="gp-sec-h"><h3 id="gp-plan-h">Starting point</h3><span class="inference-label gp-inf" title="Drafted by the tool from its plan library">${icon('sparkle')}Tool inference</span></div>
        <p class="gp-p gp-what">${esc(g.what)}</p>
        <div class="gp-plan">
          <ol class="gp-steps" aria-label="First steps">${g.first_steps.map((x) => `<li>${esc(british(x))}</li>`).join('')}</ol>
          <dl class="meta-list gp-plan-meta">
            <div><dt>Cost</dt><dd>${esc(g.cost)}</dd></div>
            <div><dt>Who</dt><dd>${esc(british(g.profile))}</dd></div>
          </dl>
        </div>
      </section>

      <section class="gp-sec" aria-labelledby="gp-real-h">
        <div class="gp-sec-h"><h3 id="gp-real-h">Outside open listings</h3>${levelBadge(g.gap_level)}${lit ? '<span class="badge outline gp-check" title="Matches come from a keyword search; check each is relevant">Check relevance</span>' : ''}</div>
        ${lit ? `<div class="gp-ev" title="${esc(g.evidence_note || '')}">
          <details class="gp-evd"${lit.top_papers?.length ? '' : ' data-empty'}>
            <summary>${icon('file')}<b class="gp-ev-v">${num(lit.papers_total)}</b><span class="gp-ev-l">recent papers</span>${lit.top_papers?.length ? icon('chevronDown', 'gp-chev') : ''}</summary>
            ${lit.top_papers?.length ? refList(lit.top_papers, 'file', (x) => `${esc(x.year || '')}${x.citations != null ? ` · ${plural(x.citations, 'citation')}` : ''}`) : ''}
          </details>
          ${rg ? `<details class="gp-evd"${rg.examples?.length ? '' : ' data-empty'}>
            <summary>${icon('scale')}<b class="gp-ev-v">${num(rg.n)}</b><span class="gp-ev-l">public grants${rg.total_usd ? ` · ${esc(money(rg.total_usd))}` : ''}</span>${rg.examples?.length ? icon('chevronDown', 'gp-chev') : ''}</summary>
            ${rg.examples?.length ? refList(rg.examples, 'scale', (x) => `${esc(x.funder || '')}${x.amount ? ` · ${esc(moneyFull(x.amount))}` : ''}`) : ''}
          </details>` : ''}
          ${lit.search_url ? `<div class="gp-ev-foot">${srcLink(lit.search_url, 'OpenAlex search')}</div>` : ''}
        </div>` : '<p class="gp-muted">Not checked yet.</p>'}
      </section>

      <section class="gp-sec" aria-labelledby="gp-people-h">
        <div class="gp-sec-h"><h3 id="gp-people-h">People to consider</h3></div>
        ${g.people?.length ? `<ul class="gp-people">${groupPeople(g.people).map((grp) => grp.people.length > 1 ? `<li class="gp-person gp-group">
            <span class="gp-av gp-av-group" aria-hidden="true" title="${esc(String(grp.people.length))} people">${icon('users')}</span>
            <div class="gp-person-b"><div class="gp-person-n"><span data-content>${esc(grp.people.map((x) => x.name).join(' · ').replace(/\b(\d{1,3}) · (\d{3})\b/g, '$1,$2'))}</span>${sugg}</div><p class="gp-person-basis" data-content title="${esc(String(grp.basis || '').replace(/^Author of /, 'Authors of '))}">${esc(String(grp.basis || '').replace(/^Author of /, 'Authors of '))}</p>${srcLink(grp.source_url, 'Source')}</div>
          </li>` : `<li class="gp-person">
            <span class="gp-av" aria-hidden="true">${esc(initials(grp.people[0].name))}</span>
            <div class="gp-person-b"><div class="gp-person-n"><span data-content>${esc(grp.people[0].name)}</span>${sugg}</div><p class="gp-person-basis" data-content title="${esc(grp.basis)}">${esc(grp.basis)}</p>${srcLink(grp.source_url, 'Source')}</div>
          </li>`).join('')}</ul>` : '<p class="gp-muted">None found in public sources.</p>'}
      </section>

      <section class="gp-sec gp-private" aria-labelledby="gp-priv-h">
        <div class="gp-sec-h"><h3 id="gp-priv-h">Your talent pool</h3>${privateBadge()}</div>
        ${g.private_talent?.connected
          ? (g.private_talent.matches?.length
            ? `<ul class="gp-talent">${g.private_talent.matches.map((m) => `<li><span class="gp-av priv" aria-hidden="true">${esc(initials(m.name))}</span><div><div class="gp-person-n"><span data-content>${esc(m.name)}</span>${m.role ? `<span class="gp-person-k" data-content>${esc(m.role)}</span>` : ''}</div>${m.evidence?.length ? `<div class="gp-ref-m" title="Matched on these words">${icon('search')}<span data-content>${esc(m.evidence.join(', '))}</span></div>` : ''}</div></li>`).join('')}</ul>`
            : '<p class="gp-muted">No match in your talent list.</p>')
          : `<div class="gp-priv-empty"><p>Upload a talent list to match people here.</p><a class="btn sm" href="${href('data')}">${icon('upload')}Add talent list</a></div>`}
      </section>`;
  }

  function rfpHtml(d) {
    return `<div class="gp-rfp-card">
      <div class="gp-rfp-head"><div><div class="gp-label">Starting point</div><h4>${esc(d.title)}</h4></div><button class="btn sm" type="button" data-copy>${icon('copy')}Copy</button></div>
      <div class="gp-rfp-body">${rfpBody(d.body)}</div>
      <details class="gp-rfp-foot"><summary>${icon('info')}Method</summary><p>${esc(d.method)}</p></details>
    </div>`;
  }

  function wire(i) {
    const btn = $('[data-rfp]', detail);
    btn.addEventListener('click', async () => {
      const key = `${sid()}:${i}`;
      const sec = $('#gp-rfp-sec', detail);
      if (!drafts.has(key)) {
        btn.disabled = true;
        btn.innerHTML = `${icon('refresh')}Drafting…`;
        sec.hidden = false;
        sec.open = true;
        $('[data-rfp-out]', detail).innerHTML = '<div class="gp-rfp-card"><div class="skel line" style="width:60%"></div><div class="skel line"></div><div class="skel line" style="width:85%"></div><div class="skel line" style="width:70%"></div></div>';
        try {
          drafts.set(key, await api(`/api/sessions/${sid()}/rfp`, { method: 'POST', body: { index: i } }));
        } catch (e) {
          sec.hidden = true;
          btn.disabled = false;
          btn.innerHTML = `${icon('file')}Draft RFP`;
          toast(`Could not draft the request: ${e.message}`, { kind: 'error' });
          return;
        }
        if (current !== i) return;
        $('[data-rfp-out]', detail).innerHTML = rfpHtml(drafts.get(key));
        wireCopy(drafts.get(key));
        btn.disabled = false;
        btn.innerHTML = `${icon('file')}Show RFP`;
      }
      sec.hidden = false;
      sec.open = true;
      sec.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
    const d = drafts.get(`${sid()}:${i}`);
    if (d) wireCopy(d);
  }
  function wireCopy(d) {
    $('[data-copy]', detail)?.addEventListener('click', async () => {
      const ok = await copyText(`${d.title}\n\n${d.body.replace(/\*\*([^*]+)\*\*/g, '$1')}`);
      toast(ok ? 'Copied' : 'Could not copy', { kind: ok ? 'ok' : 'error' });
    });
  }

  const list = $('.gp-list', host);
  list.addEventListener('click', (e) => { const b = e.target.closest('.gp-item'); if (b) show(b.dataset.i, { focus: true }); });
  list.addEventListener('keydown', (e) => {
    if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
    const items = $$('.gp-item', list);
    const at = items.indexOf(document.activeElement);
    if (at < 0) return;
    e.preventDefault();
    items[Math.max(0, Math.min(items.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)))].focus();
  });
  show(query?.i || 0);
  return undefined;
}

function initials(name) {
  const parts = String(name || '').replace(/,/g, ' ').split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}
