// The shelf: earlier briefs listed as documents, each with its date and the funder’s opening line (verbatim).
import { esc, api, fmtShort, fmtTime, q, plural } from './util.js';
import { state, tname } from './state.js';

const STAGE = { results: 'Brief ready', first_read: 'Awaiting the sealed note', summary: 'Being read back', confirm: 'Choosing threat models', crux: 'At the cruxes' };

export async function renderShelf(main) {
  main.innerHTML = '<div class="companion shelf view-in"><div class="ph"><span class="ph-note">Fetching your briefs…</span><i></i><i></i><i></i></div></div>';
  const nav = main.dataset.nav;
  const list = await api('/api/sessions');
  if (main.dataset.nav !== nav) return;
  const ready = list.filter((s) => s.stage === 'results');
  const real = ready.filter((s) => !s.persona);
  const demo = ready.filter((s) => s.persona);
  const open = list.filter((s) => s.stage !== 'results' && s.opening && !s.persona);
  const card = (s) => {
    const href = s.stage === 'results' ? `/brief/${s.id}` : `/interview/${s.id}`;
    return `<li class="shelf-item${s.stage === 'results' ? '' : ' draft'}">
      <a class="shelf-doc" href="${esc(href)}" data-nav>
        <span class="sd-top"><span class="kicker">${esc(fmtShort(s.created_at))} · ${esc(fmtTime(s.created_at))}</span>${s.persona ? '<span class="tag demo">demo persona</span>' : ''}</span>
        <span class="sd-title">Your giving thesis</span>
        <span class="sd-open">${s.opening ? q(s.opening) : '<span class="faint">No opening statement yet.</span>'}</span>
        <span class="sd-meta sans">${esc(STAGE[s.stage] || 'In interview')}${s.templates?.length ? ` · ${s.templates.map((t) => esc(tname(t))).join(', ')}` : ''}${s.decisions ? ` · ${esc(plural(s.decisions, 'decision'))}` : ''}</span>
      </a>
      <span class="sd-actions sans small">${s.stage === 'results' ? `<a href="/api/sessions/${esc(s.id)}/export" download="thesismap-${esc(s.id)}.json">Export log</a>` : ''}</span>
    </li>`;
  };
  const empty = list.filter((s) => !s.opening).length;
  main.innerHTML = `<div class="companion shelf view-in">
    <header class="doc-head">
      <p class="kicker"><span class="acc">ThesisMap</span> · Your shelf</p>
      <h1 class="doc-title">Briefs on this machine</h1>
      <p class="doc-dek">Each interview produces a brief, dated and kept here with your decisions. Open one to read it, decide in its margin, or save it as a PDF.</p>
      <p class="sans small"><button type="button" class="btn primary" id="shelf-new">Begin a new brief</button> <button type="button" class="btn" id="shelf-demo">Watch the demo persona</button></p>
    </header>
    ${real.length ? `<section aria-labelledby="sh-ready"><h2 class="doc-h2" id="sh-ready">Your briefs <span class="faint num">${real.length}</span></h2><ol class="shelf-list">${real.map(card).join('')}</ol></section>` : '<p class="muted shelf-empty">No briefs of your own yet. A brief is produced once the interview is complete and your note is sealed.</p>'}
    ${demo.length ? `<section aria-labelledby="sh-demo"><h2 class="doc-h2" id="sh-demo">The demo persona <span class="faint num">${demo.length} ${demo.length === 1 ? 'run' : 'runs'}</span></h2>
      <p class="small muted">A fictional funder played through the real interview. The latest run is shown${demo.length > 1 ? '; earlier runs are folded away' : ''}.</p>
      <ol class="shelf-list">${card(demo[0])}</ol>
      ${demo.length > 1 ? `<details class="older"><summary class="sans small">Earlier demo runs (${demo.length - 1})</summary><ul class="older-list sans small">${demo.slice(1).map((s) => `<li><a href="/brief/${esc(s.id)}" data-nav>${esc(fmtShort(s.created_at))}, ${esc(fmtTime(s.created_at))}</a>${s.decisions ? ` · ${plural(s.decisions, 'decision')}` : ''}</li>`).join('')}</ul></details>` : ''}</section>` : ''}
    ${open.length ? `<section aria-labelledby="sh-open"><h2 class="doc-h2" id="sh-open">Interviews in progress <span class="faint num">${open.length}</span></h2><ol class="shelf-list">${open.map(card).join('')}</ol></section>` : ''}
    ${empty ? `<p class="faint small sans">${plural(empty, 'interview')} not yet begun ${empty === 1 ? 'is' : 'are'} not shown.</p>` : ''}
    <p class="sans small"><a href="/api/log/export?format=json" download="thesismap-log.json">Export every decision log (JSON)</a> · <a href="/api/log/export?format=csv" download="thesismap-log.csv">Every decision (CSV)</a></p>
  </div>`;
  main.querySelector('#shelf-new').addEventListener('click', () => document.getElementById('btn-new').click());
  main.querySelector('#shelf-demo').addEventListener('click', () => document.getElementById('btn-demo').click());
  void state;
}
