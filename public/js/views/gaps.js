// Gaps: steps in the funder's threat models with too little gate-passing work, each with a starting-point plan,
// evidence on whether it really is a gap, suggested people (public sources only), an RFP draft and the private talent slot.
import { $, $$, esc, money, moneyFull, num, plural, emptyState, link, srcLink, privateBadge, copyText, stanceLabel, british } from '../util.js';
import { icon } from '../icons.js';
import { api, sid, getResults, getOverview } from '../api.js';
import { href, toast } from '../shell.js';

// Each level says what the literature and grant search outside the open listings found (see "Is it really a gap?").
const LEVEL = {
  'likely gap': { label: 'Likely gap', cls: 'warn', ic: 'flag', tip: 'Little recent work or funding of this kind found outside the open listings either.' },
  'partly covered': { label: 'Partly covered elsewhere', cls: 'neutral', ic: 'layers', tip: 'Some recent papers or public grants of this kind exist outside the open listings; check whether they address this step.' },
  'active elsewhere': { label: 'Active elsewhere', cls: 'neutral', ic: 'layers', tip: 'Plenty of recent work or funding of this kind exists outside the open listings; the gap is only among open asks.' },
  unchecked: { label: 'Not yet checked', cls: 'neutral', ic: 'question', tip: 'The literature and grant search has not been run for this gap.' },
};
const levelBadge = (l) => { const x = LEVEL[l] || { label: l || 'Unclear', cls: 'neutral', ic: 'question' }; return `<span class="badge ${x.cls}"${x.tip ? ` title="${esc(x.tip)}"` : ''}>${icon(x.ic)}${esc(x.label)}</span>`; };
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
      <div class="titles"><h1>Gaps</h1><p class="desc">Steps in your threat models where little open, gate-passing work exists. Each plan is a starting point for you to shape, not a recommendation to fund.</p></div>
      <div class="actions"><a class="btn" href="${href('map')}">${icon('map')}See them on the map</a></div>
    </div>
    ${gaps.length ? `<div class="gp-layout">
      <nav class="gp-list" aria-label="Gaps">
        <div class="gp-list-head"><span class="overline">${esc(plural(gaps.length, 'gap'))}</span><span class="gp-list-sub">across ${esc(plural(templates.length, 'threat model'))}</span></div>
        ${gaps.map((g, i) => `<button class="gp-item" type="button" data-i="${i}" aria-current="false">
          <span class="gp-item-k">${esc(g.template_name)}</span>
          <span class="gp-item-t">${esc(g.title)}</span>
          <span class="gp-item-m">${levelBadge(g.gap_level)}<span class="gp-supply" title="Open options addressing it that pass the gate, of all that address it"><b>${num(g.supply_passing)}</b> pass the gate · ${num(g.supply_any)} in total</span></span>
        </button>`).join('')}
      </nav>
      <article class="card gp-detail" id="gp-detail" tabindex="-1" aria-live="polite"></article>
    </div>` : `<div class="card">${emptyState({ ic: 'gaps', title: 'No clear gaps', body: 'Every step you weighted has open work that passes the quality gate. Gaps appear here when a step you care about has too little.', actions: `<a class="btn" href="${href('pipeline')}">${icon('pipeline')}Open the pipeline</a>` })}</div>`}`;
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
    return `
      <header class="gp-head">
        <div class="gp-crumbs"><span>${esc(g.template_name)}</span>${icon('chevronRight')}<span>${esc(g.step_label)}</span></div>
        <h2>${esc(g.title)}</h2>
        <div class="gp-head-meta">${levelBadge(g.gap_level)}<span class="badge outline">${esc(g.intervention_name)}</span><span class="gp-stance">${g.template === 'own-chain' ? 'A step in your own words' : `Your stance: ${esc(stanceLabel(g.step_state))}`}</span></div>
        <div class="gp-head-actions"><button class="btn primary" type="button" data-rfp>${icon('file')}${draft ? 'Show the request for proposals' : 'Draft a request for proposals'}</button><a class="btn" href="${href('map', null, { node: `s:${g.template}:${g.step}` })}">${icon('map')}Show the step on the map</a></div>
      </header>

      <section class="gp-sec gp-why" aria-labelledby="gp-why-h">
        <h3 id="gp-why-h">Why this kind of work is a gap</h3>
        ${onStep(g)?.passing ? `<p class="gp-p gp-why-sub">The gap is ${esc(lc(g.intervention_name))} on this step. The step itself is covered by ${plural(onStep(g).passing, 'gate-passing option')} doing other kinds of work.</p>` : ''}
        <div class="gp-figs">
          <div class="gp-fig"><div class="gp-fig-v">${num(g.supply_passing)}</div><div class="gp-fig-l">open options for ${esc(lc(g.intervention_name))} that pass the gate</div></div>
          <div class="gp-fig"><div class="gp-fig-v">${num(g.supply_any)}</div><div class="gp-fig-l">open options for ${esc(lc(g.intervention_name))}, of any quality</div></div>
          ${onStep(g) ? `<div class="gp-fig"><div class="gp-fig-v">${num(onStep(g).passing)}</div><div class="gp-fig-l">gate-passing options on this step through other kinds of work</div></div>` : ''}
          <div class="gp-fig" title="Threat-model weight × step weight, from your answers"><div class="gp-fig-v">${esc(Number(g.demand).toFixed(2).replace(/\.?0+$/, '') || '0')}</div><div class="gp-fig-l">how much this step weighs in your thesis (0 to 1)</div></div>
        </div>
        <p class="gp-p">${esc(g.why_gap)}</p>
      </section>

      <section class="gp-sec" id="gp-rfp-sec" aria-labelledby="gp-rfp-h" ${draft ? '' : 'hidden'}>
        <h3 id="gp-rfp-h">Request for proposals</h3>
        <div class="gp-rfp" data-rfp-out>${draft ? rfpHtml(draft) : ''}</div>
      </section>

      <section class="gp-sec" aria-labelledby="gp-plan-h">
        <div class="gp-sec-h"><h3 id="gp-plan-h">A starting-point plan</h3><span class="inference-label">${icon('sparkle')}Drafted by the tool from its plan library</span></div>
        <p class="gp-p gp-what">${esc(g.what)}</p>
        <div class="gp-plan">
          <div class="gp-plan-steps"><div class="gp-label">First steps</div><ol class="gp-steps">${g.first_steps.map((s) => `<li>${esc(british(s))}</li>`).join('')}</ol></div>
          <dl class="meta-list gp-plan-meta">
            <div><dt>Rough cost</dt><dd>${esc(g.cost)}</dd></div>
            <div><dt>Who could do it</dt><dd>${esc(british(g.profile))}</dd></div>
          </dl>
        </div>
      </section>

      <section class="gp-sec" aria-labelledby="gp-real-h">
        <div class="gp-sec-h"><h3 id="gp-real-h">Is it really a gap?</h3>${levelBadge(g.gap_level)}</div>
        <p class="gp-p">${esc(g.evidence_note || '')}</p>
        ${lit ? `<div class="gp-ev">
          <div class="gp-ev-figs">
            <div><span class="gp-ev-v">${num(lit.papers_total)}</span><span class="gp-ev-l">recent papers matching the search</span></div>
            ${rg ? `<div><span class="gp-ev-v">${num(rg.n)}</span><span class="gp-ev-l">recent public grants of this kind${rg.total_usd ? `, ${esc(money(rg.total_usd))} in all` : ''}</span></div>` : ''}
          </div>
          ${lit.top_papers?.length ? `<div class="gp-ev-block"><div class="gp-label">Papers matching the search <span class="gp-check">check relevance</span></div><ul class="gp-refs">${lit.top_papers.map((p) => `<li>${icon('file')}<span>${link(p.url, p.title)}<span class="gp-ref-m">${esc(p.year || '')}${p.citations != null ? ` · ${plural(p.citations, 'citation')}` : ''}</span></span></li>`).join('')}</ul></div>` : ''}
          ${rg?.examples?.length ? `<div class="gp-ev-block"><div class="gp-label">Recent public grants of this kind <span class="gp-check">check relevance</span></div><ul class="gp-refs">${rg.examples.map((x) => `<li>${icon('scale')}<span>${link(x.url, x.name)}<span class="gp-ref-m">${esc(x.funder || '')}${x.amount ? ` · ${esc(moneyFull(x.amount))}` : ''}</span></span></li>`).join('')}</ul></div>` : ''}
          ${lit.search_url ? `<div class="gp-ev-foot">${srcLink(lit.search_url, 'See the full literature search on OpenAlex')}</div>` : ''}
        </div>` : '<p class="gp-muted">Not yet checked against the literature and public grants.</p>'}
      </section>

      <section class="gp-sec" aria-labelledby="gp-people-h">
        <div class="gp-sec-h"><h3 id="gp-people-h">People and groups to consider</h3></div>
        <div class="gp-sugg">${icon('info')}<span><b>Suggestions for you to check.</b> Public, professional information only, each with its source. No contact details.</span></div>
        ${g.people?.length ? `<ul class="gp-people">${groupPeople(g.people).map((grp) => grp.people.length > 1 ? `<li class="gp-person gp-group">
            <span class="gp-av gp-av-group" aria-hidden="true" title="${esc(String(grp.people.length))} people">${icon('users')}</span>
            <div class="gp-person-b"><div class="gp-person-n">${esc(grp.people.map((p) => p.name).join(' · ').replace(/\b(\d{1,3}) · (\d{3})\b/g, '$1,$2'))}${grp.kind ? `<span class="gp-person-k">${esc(grp.kind)}s</span>` : ''}</div><p class="gp-person-basis full">${esc(String(grp.basis || '').replace(/^Author of /, 'Authors of '))}</p>${srcLink(grp.source_url, 'Source')}</div>
          </li>` : `<li class="gp-person">
            <span class="gp-av" aria-hidden="true">${esc(initials(grp.people[0].name))}</span>
            <div class="gp-person-b"><div class="gp-person-n">${esc(grp.people[0].name)}${grp.kind ? `<span class="gp-person-k">${esc(grp.kind)}</span>` : ''}</div><p class="gp-person-basis full">${esc(grp.basis)}</p>${srcLink(grp.source_url, 'Source')}</div>
          </li>`).join('')}</ul>` : '<p class="gp-muted">None found in public sources.</p>'}
      </section>

      <section class="gp-sec gp-private" aria-labelledby="gp-priv-h">
        <div class="gp-sec-h"><h3 id="gp-priv-h">Your talent pool</h3>${privateBadge()}</div>
        ${g.private_talent?.connected
          ? (g.private_talent.matches?.length
            ? `<ul class="gp-talent">${g.private_talent.matches.map((m) => `<li><span class="gp-av priv" aria-hidden="true">${esc(initials(m.name))}</span><div><div class="gp-person-n">${esc(m.name)}${m.role ? `<span class="gp-person-k">${esc(m.role)}</span>` : ''}</div>${m.evidence?.length ? `<div class="gp-ref-m">Matched on ${esc(m.evidence.join(', '))}</div>` : ''}</div></li>`).join('')}</ul>`
            : '<p class="gp-muted">Your talent list is connected, but nobody in it matches this gap.</p>')
          : `<div class="gp-priv-empty"><p>Not connected. Add your own talent list to see matches from it here; it stays on this machine.</p><a class="btn sm" href="${href('data')}">${icon('upload')}Add your talent list</a></div>`}
      </section>`;
  }

  function rfpHtml(d) {
    return `<div class="gp-rfp-card">
      <div class="gp-rfp-head"><div><div class="gp-label">Draft · a starting point to edit</div><h4>${esc(d.title)}</h4></div><button class="btn sm" type="button" data-copy>${icon('copy')}Copy</button></div>
      <div class="gp-rfp-body">${rfpBody(d.body)}</div>
      <div class="gp-rfp-foot">${icon('info')}<span>Method: ${esc(d.method)}</span></div>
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
        $('[data-rfp-out]', detail).innerHTML = '<div class="gp-rfp-card"><div class="skel line" style="width:60%"></div><div class="skel line"></div><div class="skel line" style="width:85%"></div><div class="skel line" style="width:70%"></div></div>';
        try {
          drafts.set(key, await api(`/api/sessions/${sid()}/rfp`, { method: 'POST', body: { index: i } }));
        } catch (e) {
          sec.hidden = true;
          btn.disabled = false;
          btn.innerHTML = `${icon('file')}Draft a request for proposals`;
          toast(`Could not draft the request: ${e.message}`, { kind: 'error' });
          return;
        }
        if (current !== i) return;
        $('[data-rfp-out]', detail).innerHTML = rfpHtml(drafts.get(key));
        wireCopy(drafts.get(key));
        btn.disabled = false;
        btn.innerHTML = `${icon('file')}Show the request for proposals`;
        toast('Request for proposals drafted');
      }
      sec.hidden = false;
      sec.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
    const d = drafts.get(`${sid()}:${i}`);
    if (d) wireCopy(d);
  }
  function wireCopy(d) {
    $('[data-copy]', detail)?.addEventListener('click', async () => {
      const ok = await copyText(`${d.title}\n\n${d.body.replace(/\*\*([^*]+)\*\*/g, '$1')}`);
      toast(ok ? 'Copied to the clipboard' : 'Could not copy', { kind: ok ? 'ok' : 'error' });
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
