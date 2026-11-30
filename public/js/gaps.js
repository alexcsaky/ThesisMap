// Section 8: what is missing. (The library's plan templates lower-case the step name inside quotation marks; it is shown as the step's title.) Kinds of work a step in the funder’s threat models calls for, with little or no open work that passes the
// gate, each with a plan written by the tool (a starting point) and people from public sources (suggestions to
// check, professional information only, never contact details).
import { $$, esc, ty, link, api, cap, toast, glyph } from './util.js';

const passage = (text, margin = '', cls = '') => `<div class="passage ${cls}"><div class="text">${text}</div><div class="margin">${margin}</div></div>`;
const LEVEL_MARK = { 'likely gap': glyph('claimed'), 'active elsewhere': glyph('verified'), 'partly covered': glyph('supported') };

const STANCE = { agree: 'you accept this step', depart: 'you depart from the standard argument here', partly: 'you partly accept this step', emphasised: 'you stressed this step', reject_framing: 'you reject the framing' };
// Why it is a gap, from the engine’s counts (the engine’s own sentence is kept on hover).
function whyGap(g) {
  const kind = esc(g.intervention_name.toLowerCase());
  const lead = g.supply_passing === 0
    ? (g.supply_any === 0 ? `No open funding ask works on this step through ${kind}, whether or not it would pass the gate.` : `No open ask that passes the quality gate works on this step through ${kind}; ${g.supply_any === 1 ? 'one does' : `${esc(g.supply_any)} do`}, but ${g.supply_any === 1 ? 'it fails' : 'they fail'} the gate.`)
    : `Only ${g.supply_passing === 1 ? 'one open ask' : `${esc(g.supply_passing)} open asks`} that ${g.supply_passing === 1 ? 'passes' : 'pass'} the gate ${g.supply_passing === 1 ? 'works' : 'work'} on this step through ${kind}.`;
  return `<span title="${esc(g.why_gap)}">${lead}</span>`;
}

// The engine's basis says "a recent paper on this topic"; the literature search is loose, so say what is true:
// the paper was returned by the search, and its relevance is for the funder to check.
const basisText = (b) => String(b || '').split(/ Found by searching /)[0].replace(/^Author of a recent paper on this topic, e\.g\. /, 'Author of a paper the literature search returned (check its relevance): ');

export function gapsHtml(gaps, s, status) {
  if (!gaps?.length) return passage('<p class="lede">No clear gaps: every step you weighted has open work that passes the gate.</p>');
  const talent = status?.private?.talent > 0;
  const intro = passage(`<p class="lede">Each of these is a kind of work that a step in your threat models calls for, where little or no open funding ask that passes the gate does that kind of work on that step. Other kinds of work on the same step may well be on the shortlist: the gap is the kind of work, not the step. For each, the tool sketches what a project could look like and names people whose public work touches it. The plans are starting points written by the tool; the people are suggestions for you to check, drawn from public sources, with no contact details.</p>`);
  return intro + gaps.map((g, i) => {
    const people = g.people.slice(0, 6);
    return passage(`<h3 class="sub"><span class="subn">8.${i + 1}</span> ${esc(g.step_label)}</h3>
      <p class="gap-kicker sans"><span class="label">Missing</span> ${esc(g.intervention_name)} <span class="faint">on this step · ${esc(g.template_name)}${g.step_state && g.step_state !== 'unanswered' ? ` · ${esc(STANCE[g.step_state] || g.step_state)}` : ''}</span></p>
      <p>${ty(String(g.what || '').split(`“${String(g.step_label || '').toLowerCase()}”`).join(`“${g.step_label || ''}”`))}</p>
      <p class="muted">${whyGap(g)}</p>
      <div class="gap-plan">
        <p class="label">A starting plan <span class="faint">(written by the tool)</span></p>
        <ol>${g.first_steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
        <p class="small sans"><b>Rough cost:</b> ${esc(g.cost)}</p>
        <p class="small sans"><b>Who could do it:</b> ${esc(g.profile)}</p>
      </div>
      <p class="label">People and groups to consider <span class="faint">(suggestions for you to check)</span></p>
      ${people.length ? `<ul class="people">${people.map((p) => `<li><b>${esc(p.name)}</b> <span class="faint small sans">${esc(p.kind || '')}</span><br><span class="small" title="${esc(p.basis)}">${esc(basisText(p.basis))}</span> ${link(p.source_url, 'source')}</li>`).join('')}</ul>${g.people.length > people.length ? `<details class="more-people"><summary class="sans small">${g.people.length - people.length} more from the same sources</summary><ul class="people">${g.people.slice(people.length).map((p) => `<li><b>${esc(p.name)}</b> <span class="faint small sans">${esc(p.kind || '')}</span><br><span class="small" title="${esc(p.basis)}">${esc(basisText(p.basis))}</span> ${link(p.source_url, 'source')}</li>`).join('')}</ul></details>` : ''}` : '<p class="faint small sans">None found in public sources.</p>'}
      <div class="rfp-out" id="rfp-${i}"></div>`,
      `${g.gap_level ? `<div class="m-note"><span class="label">Is it really a gap?</span><span class="lvl">${LEVEL_MARK[g.gap_level] || ''}</span> <b>${esc(cap(g.gap_level))}.</b> ${ty(g.evidence_note || '')}${(g.literature?.top_papers || []).slice(0, 2).map((pp) => `<br><span class="faint">A paper matching the search (check relevance):</span> ${link(pp.url, `${pp.title} (${pp.year})`)}`).join('')}</div>` : g.evidence_note ? `<div class="m-note">${ty(g.evidence_note)}</div>` : ''}
       <div class="m-note screen-only"><span class="label">Request for proposals</span><button type="button" class="btn small rfp" data-i="${i}">Draft one</button><br><span class="faint small sans">A draft for you to edit, from this plan.</span></div>
       <div class="m-note${g.private_talent?.connected ? '' : ' screen-only'}"><span class="label">Your talent pool <span class="tag local">your data · local</span></span>${g.private_talent?.connected ? (g.private_talent.matches.length ? g.private_talent.matches.map((m) => `${esc(m.name)}${m.role ? ` (${esc(m.role)})` : ''} <span class="faint">matched on ${esc(m.evidence.join(', '))}</span>`).join('<br>') : 'No matches in your list.') : `Not connected. <a href="/data" data-nav>Add your talent list</a> to see matches here.`}</div>`);
  }).join('');
  void s; void talent;
}

export function wireGaps(root, ctx) {
  $$('.rfp', root).forEach((b) => b.addEventListener('click', async () => {
    const i = Number(b.dataset.i);
    b.disabled = true; b.textContent = 'Drafting…';
    try {
      const r = await api(`/api/sessions/${encodeURIComponent(ctx.s.id)}/rfp`, { method: 'POST', body: { index: i } });
      const out = document.getElementById(`rfp-${i}`);
      out.innerHTML = `<div class="rfp-draft"><p class="label">Draft request for proposals <span class="faint">(${esc(r.method || 'tool draft')}; a starting point to edit)</span></p><h4>${esc(r.title)}</h4><div class="rfp-body">${esc(r.body).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('')}</div></div>`;
      b.textContent = 'Draft again';
    } catch (e) { toast(`Could not draft: ${e.message}`); b.textContent = 'Draft one'; }
    b.disabled = false;
  }));
}
