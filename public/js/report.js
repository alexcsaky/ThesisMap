// Thesis report: one Markdown document for a funding committee. Built from the session, the results and the pipeline
// rows the app already has; the funder's words are quoted verbatim and the tool's inferences are labelled.
import { money, fmtDate, fmtDateTime, stanceLabel, isGateException, fitBest } from './util.js';
import { state, getResults, templateName, listingsFetchedAt, filtersInForce } from './api.js';

const q = (t) => String(t || '').split('\n').map((l) => `> ${l}`).join('\n');
const pct = (x) => Math.round((x || 0) * 100);

export async function thesisReport() {
  const s = state.session;
  const r = await getResults();
  const L = [];
  const words = (k) => s.statements.filter((x) => x.kind === k);
  L.push(`# ${s.name || 'Funding thesis'}${s.persona ? ' (demo persona, a fictional funder)' : ''}`, '');
  L.push(`Prepared with ThesisMap on ${fmtDateTime(new Date())}. Listings fetched ${fmtDateTime(listingsFetchedAt(r.data_as_of))} from Manifund and grantmaking.ai. Listings are self-reported: only platform records are called verified, and tool research is never called verified.`, '');

  L.push('## In the funder\'s words', '');
  // One heading per kind of statement, then each statement verbatim.
  for (const [k, head] of [['goal', 'What they want to change:'], ['worry', 'How it goes wrong:'], ['past_grants', 'Glad and regretted grants:']]) {
    const list = words(k);
    if (list.length) L.push(head, '', ...list.flatMap((st) => [q(st.text), '']));
  }

  L.push('## Threat models (tool inference, confirmed by the funder)', '');
  const STATUS = { confirmed: 'fits', partly: 'partly fits', rejected: 'does not fit', own: 'their own chain', inferred_unconfirmed: 'suggested by the tool, not marked by the funder' };
  for (const t of s.funder.templates) L.push(`- ${templateName(t.id)}: ${STATUS[t.status] || t.status}`);
  L.push('');

  const cruxes = words('crux');
  if (cruxes.length) {
    L.push('## Cruxes: where the funder agrees or departs from the standard argument', '');
    for (const st of cruxes) {
      const t = state.library?.templateById?.[st.ref?.template];
      const step = t?.steps?.find((x) => x.id === st.ref?.step);
      const stance = s.funder.templates.find((x) => x.id === st.ref?.template)?.steps?.[st.ref?.step];
      L.push(`**${step?.label || st.ref?.step}** (${t?.name || ''}): ${stanceLabel(stance)}`, '', q(st.text), '');
      const reason = s.statements.find((x) => x.kind === 'crux_reason' && x.ref?.template === st.ref?.template && x.ref?.step === st.ref?.step);
      if (reason) L.push(q(reason.text), '');
    }
  }

  const m = s.funder.money || {};
  L.push('## Money and constraints', '', `- Typical grant ${money(m.typical_grant?.best)} (range ${money(m.typical_grant?.low)} to ${money(m.typical_grant?.high)})`, `- Budget ${money(m.total_budget)}`, `- Filters applied (tool inference): ${filtersInForce(s).join('; ') || 'none'}`, '');

  if (s.first_read) L.push('## First read, locked before any recommendation', '', `Recorded ${fmtDateTime(s.first_read.at)}.`, '', q(s.first_read.text), '');
  const c = r.comparison;
  if (c) {
    const names = (a) => a.map((x) => x.name).join(', ') || 'none';
    L.push(`Where the tool agrees and differs: both name ${names(c.agree)}; the tool adds ${names(c.tool_only)}; only the funder names ${names(c.funder_only)}.`, '');
  }

  L.push('## Pipeline', '', `${r.counts.total} open listings; ${r.counts.close_matches} close to this thesis; ${r.counts.passing_close} pass the quality gate; ${r.shortlist.length} shortlisted.${r.fallback_used ? ' No option that fits passed the gate: the shortlist shows the closest fits, flagged as possibly low quality but the only close match.' : ''}`, '');
  L.push('Gate and fit are separate: the gate is pass or fail; fit (0 to 100) ranks what passes.', '');
  { const n = r.shortlist.filter((x) => isGateException(x.gate)).length; if (n) L.push(`${n} of the ${r.shortlist.length} shortlisted pass by exception: a small first ask (up to the small-ask limit in the gate settings) from a team with little public record. In the back-test such grants delivered at about the base rate, so read these as a chance, not a track record.`, ''); }
  L.push('| # | Option | Gate | Fit | Ask | Addresses | Decision |', '|---|---|---|---|---|---|---|');
  const latest = new Map((s.decisions || []).map((d) => [d.opportunity_id, d]));
  r.shortlist.forEach((x, i) => {
    const o = x.opportunity;
    const a = o.amount || {};
    const ask = a.min == null ? '—' : a.ideal && a.ideal !== a.min ? `${money(a.min)}–${money(a.ideal)}` : money(a.min);
    const gate = isGateException(x.gate) ? 'passes by exception' : x.gate.passed ? 'passes' : 'fails';
    const best = fitBest(x.fit);
    const d = latest.get(x.id);
    const cell = (t) => String(t || '').replace(/\|/g, '/').replace(/\n/g, ' ');
    L.push(`| ${i + 1} | [${cell(o.title)}](${o.source_url}) | ${gate} | ${pct(x.fit.score)} | ${ask} | ${cell(best ? `${best.step_label} (${best.template_name})` : '')} | ${d ? `${d.decision}${d.amount ? ` ${money(d.amount)}` : ''}` : ''} |`);
  });
  L.push('');

  if (s.decisions?.length) {
    L.push('## Decisions', '');
    for (const d of s.decisions) L.push(`- ${fmtDateTime(d.at)}: **${d.decision}**${d.amount ? ` ${money(d.amount)}` : ''} on ${d.title} (tool rank ${d.tool_rank ?? 'n/a'}, gate ${d.gate_passed == null ? 'n/a' : d.gate_passed ? 'passed' : 'failed'})${d.note ? `\n\n${q(d.note)}` : ''}`);
    L.push('');
  }
  if (r.gaps?.length) {
    L.push('## Gaps: steps with little gate-passing work (starting points, not recommendations)', '');
    for (const g of r.gaps) L.push(`- ${g.title}: ${g.supply_passing} gate-passing ${g.supply_passing === 1 ? 'option' : 'options'} for this kind of work (${g.template_name}).`);
    L.push('');
  }
  L.push(`---`, '', `Generated by ThesisMap. Data as of ${fmtDate(listingsFetchedAt(r.data_as_of))}.`);
  return L.join('\n');
}

export async function downloadThesisReport() {
  const md = await thesisReport();
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `thesismap-thesis-${state.session.id}.md`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
