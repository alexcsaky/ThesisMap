// 01 Mandate: the interview on the left, and the mandate document assembling itself on the right.
// The funder's statements are quoted verbatim; anything the tool inferred is labelled "Tool inference".
import { $, $$, esc, link, money, dateTime, dateOnly, timeOnly, toast , errText } from '../util.js';
import { state, portfolio, reply, templateName } from '../state.js';

let el = null;
const seen = new Set();
let firstPaint = true;
let pane = 'interview'; // narrow screens show one pane at a time
const shownTurns = new Set(); // turns already on screen: only new ones animate in

const STAGE_NAME = { goal: 'Objectives', worry: 'Beliefs', worry_more: 'Beliefs', confirm: 'Threat models', crux: 'Challenge', past: 'Lessons', grant_size: 'Ticket size', budget: 'Budget', constraints: 'Constraints', summary: 'Review', first_read: 'Pre-commitment', results: 'Signed' };

export function render(root) {
  el = root;
  firstPaint = true;
  el.className = 'view wide';
  el.innerHTML = `<div class="pane-switch" role="group" aria-label="Show">
      <button type="button" data-pane="interview" aria-pressed="${pane === 'interview'}">Interview</button>
      <button type="button" data-pane="doc" aria-pressed="${pane === 'doc'}">Mandate <span class="num" id="pane-count"></span></button>
    </div>
    <div class="mandate-grid pane-${pane}">
    <section class="interview" aria-label="Mandate interview">
      <div class="interview-head"><div><div class="kicker">Section 01 · Mandate</div><h1>Interview</h1></div><span class="plain" id="stage-name"></span></div>
      <div class="steps" id="steps" aria-hidden="true"></div>
      <div class="step-label" id="step-label"></div>
      <div class="thread" id="thread" aria-live="polite" aria-relevant="additions"></div>
      <form class="composer" id="composer" autocomplete="off">
        <div class="chips" id="chips"></div>
        <div class="compose-row" id="compose-row">
          <label class="sr" for="input">Your reply</label>
          <textarea id="input" rows="3" placeholder="Answer in your own words…"></textarea>
          <button type="submit" class="btn primary" id="send">Send</button>
        </div>
        <div class="compose-note" id="compose-note">Any question but the ticket size can be skipped. Your words are stored exactly as you write them.</div>
      </form>
    </section>
    <section class="mandate-doc" aria-label="Mandate document"><article class="sheet" id="mdoc"></article></section>
  </div>`;
  $$('[data-pane]', el).forEach((b) => b.addEventListener('click', () => {
    pane = b.dataset.pane;
    $$('[data-pane]', el).forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.pane === pane)));
    $('.mandate-grid', el).className = `mandate-grid pane-${pane}${state.session?.stage === 'results' ? ' signed' : ''}`;
    window.scrollTo(0, 0);
  }));
  $('#composer').addEventListener('submit', (e) => { e.preventDefault(); const t = $('#input').value.trim(); if (t) send({ text: t }); });
  $('#input').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#composer').requestSubmit(); } });
  paint();
}

export function update(what) {
  if (!el || !document.body.contains(el) || !$('#thread')) return false;
  if (what === 'busy') { $('#send') && ($('#send').disabled = state.busy); $$('#chips button').forEach((b) => { b.disabled = state.busy; }); return true; }
  if (what === 'statuses') { paintThread(); return true; }
  if (what === 'decision' || what === 'demo') return true;
  const wasDone = $('#composer')?.classList.contains('hidden');
  paint();
  // When the interview completes, show the signed mandate from its title rather than mid-scroll.
  if ((!wasDone || (what === 'results' && state.demo)) && state.session?.stage === 'results') window.scrollTo({ top: 0, behavior: 'auto' });
  return true;
}

async function send(input) {
  try {
    await reply(input);
    $('#input') && ($('#input').value = '');
  } catch (e) { toast(errText(e)); }
}

const lastTool = () => [...state.session.turns].reverse().find((t) => t.role === 'tool');

function paint() {
  const s = state.session;
  if (!s) return;
  const lt = lastTool();
  const p = lt?.progress || { step: 11, of: 11 };
  const done = s.stage === 'results';
  $('.mandate-grid', el)?.classList.toggle('signed', done);
  $('#steps').innerHTML = Array.from({ length: p.of }, (_, i) => `<i class="${i + 1 < p.step || done ? 'done' : i + 1 === p.step ? 'now' : ''}"></i>`).join('');
  $('#step-label').innerHTML = done ? '<span>Interview complete · mandate signed</span>' : `<span>Step ${p.step} of ${p.of}${lt.card?.type === 'crux' ? ` · challenge ${lt.card.n} of ${lt.card.of}` : ''}</span><span>${esc(STAGE_NAME[s.stage] || '')}</span>`;
  $('#stage-name').textContent = s.persona ? 'Demo funder' : '';
  if ($('#pane-count')) $('#pane-count').textContent = s.statements.length ? `· ${s.statements.length} ${s.statements.length === 1 ? 'entry' : 'entries'}` : '';
  paintThread();
  paintComposer();
  paintDoc();
  firstPaint = false;
}

// ---------- interview thread ----------
function paintThread() {
  const s = state.session;
  const lt = lastTool();
  const thread = $('#thread');
  const intro = s.turns.some((t) => t.role === 'funder') ? '' : introHtml();
  thread.innerHTML = intro + s.turns.map((t) => turnHtml(t, t === lt).replace('class="turn ', `class="${shownTurns.has(`${s.id}:${t.id}`) || firstPaint ? 'old ' : ''}turn `)).join('') + (s.stage === 'results' ? completeHtml() : '');
  s.turns.forEach((t) => shownTurns.add(`${s.id}:${t.id}`));
  wireConfirm();
  $('#intro-demo')?.addEventListener('click', () => $('#btn-demo').click());
  thread.style.scrollBehavior = firstPaint || state.session?.stage === 'results' ? 'auto' : '';
  thread.scrollTop = thread.scrollHeight;
}

function turnHtml(t, live) {
  // Marks on the threat models are buttons the funder pressed; the engine writes them out as a line. Shown as a
  // recorded choice, not as a quotation, since the funder did not type those words.
  if (t.role === 'funder' && t.stage === 'confirm') return `<div class="turn funder choice"><div class="who">${state.session.persona ? 'Demo funder' : 'You'} · ${esc(timeOnly(t.at))} · recorded choice</div><div class="txt">${esc(t.text)}</div></div>`;
  if (t.role === 'funder') return `<div class="turn funder"><div class="who">${state.session.persona ? 'Demo funder' : 'You'} · ${esc(timeOnly(t.at))}</div><div class="txt">${esc(t.text)}</div></div>`;
  let h = `<div class="turn tool"><div class="who">ThesisMap</div><div class="txt">${esc(t.text)}</div>`;
  if (t.card?.type === 'crux') {
    const c = t.card;
    h += `<div class="crux-card"><div class="ch"><span>Consensus view · ${esc(c.template_name)}</span><span>Step: ${esc(c.step_label)}</span></div>
      <div class="cb"><div class="consensus">${esc(c.standard_view)}</div>
      <div class="src">Who argues it: ${c.source ? link(c.source.url, `${c.source.title}${c.source.author ? `, ${c.source.author}` : ''}`) : 'threat-model library'}</div>
      <div class="q"><b>The crux.</b> ${esc(c.question)}</div></div></div>`;
    if (t.followup) h += `<span class="hint">${esc(t.followup)}</span>`;
  }
  if (t.departure && t.sub === 'challenge') {
    h += `<div class="challenge"><span class="lab">Challenge · the counter-position</span><div class="alt">“${esc(t.departure.view)}”</div>
      ${t.departure.source ? `<div class="small">Who argues this: ${link(t.departure.source, t.departure.source_title || t.departure.source)}</div>` : ''}</div>`;
  }
  if (t.card?.type === 'template_confirm') h += confirmHtml(t, live);
  if (t.card?.type === 'summary' && live) h += summaryHtml();
  if (t.hint) h += `<span class="hint">${esc(t.hint)}</span>`;
  return h + '</div>';
}

function confirmHtml(t, live) {
  return `<div class="tm-card"><div class="infer" style="border:0;border-bottom:1px dashed var(--rule-2);border-radius:0"><span class="infer-label">Tool inference</span>Matched against the threat-model library. Mark each one; the phrases each match rests on are shown, and your own words are in the mandate.</div>
    ${t.card.options.map((o) => `<div class="tm-opt" data-id="${esc(o.id)}">
      <div class="nm"><span>${esc(o.name)}</span><span class="plain num">match ${Math.round(o.score * 100)}%</span></div>
      <div class="ol">${esc(o.one_line || '')}</div>
      <div class="ph">${o.phrases.length ? `<span class="muted">Matched phrases, found in your words:</span> ${o.phrases.map((p) => `<span class="quote">“${esc(p)}”</span>`).join(', ')}` : '<span class="muted">No direct overlap with your words.</span>'}</div>
      ${o.why ? `<div class="ol">Why (model): ${esc(o.why)}</div>` : ''}
      ${live ? `<div class="seg" role="group" aria-label="Does ${esc(o.name)} fit?">${['fits', 'partly', 'no'].map((v) => `<button type="button" data-v="${v}" aria-pressed="${state.statuses[o.id] === v}">${{ fits: 'Fits', partly: 'Partly', no: 'Does not fit' }[v]}</button>`).join('')}</div>` : ''}
    </div>`).join('')}
    ${live ? '<div class="tm-opt" style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn primary" id="confirm-go">Continue</button><button type="button" class="btn" id="confirm-own">None fit: use my own chain</button></div>' : ''}</div>`;
}

function wireConfirm() {
  $$('#thread .tm-opt[data-id]').forEach((row) => {
    $$('.seg button', row).forEach((b) => b.addEventListener('click', () => {
      state.statuses[row.dataset.id] = b.dataset.v;
      $$('.seg button', row).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    }));
  });
  $('#confirm-go')?.addEventListener('click', () => send({ statuses: state.statuses }));
  $('#confirm-own')?.addEventListener('click', () => send({ choice: 'own_chain', statuses: state.statuses }));
}

function summaryHtml() {
  const s = state.session;
  const q = (k) => s.statements.filter((x) => x.kind === k).map((x) => `<blockquote class="words sm">${esc(x.text)}</blockquote>`).join('');
  const m = s.funder.money;
  const c = s.funder.constraints || {};
  return `<div class="crux-card"><div class="ch"><span>What I heard</span><span>The full draft is in the mandate</span></div><div class="cb">
    <div class="kicker" style="margin-bottom:6px">You want to change</div>${q('goal') || '<p class="empty-line">Not stated.</p>'}
    <div class="kicker" style="margin:10px 0 6px">How it goes wrong, in your words</div>${q('worry') || '<p class="empty-line">Not stated.</p>'}
    <div class="infer"><span class="infer-label">Tool inferences</span>
      ${s.funder.templates.map((t) => `${esc(templateName(t.id))}: <b>${esc(t.status.replace('_', ' '))}</b>`).join(' · ')}<br>
      Typical grant ${money(m.typical_grant?.best)} (range ${money(m.typical_grant?.low)} to ${money(m.typical_grant?.high)}); total budget ${money(m.total_budget)}<br>
      Filters: ${esc((c.applied || []).join('; ') || 'none')}</div></div></div>`;
}

function introHtml() {
  const st = state.status;
  const n = st?.data?.count;
  return `<div class="intro old turn">
    <p class="intro-lede">ThesisMap draws up your giving mandate in your own words, challenges it where it departs from the consensus view, and seals your first instinct before showing you anything. Only then does it run diligence on ${n ? `<b class="num">${n}</b> open funding opportunities` : 'the open funding opportunities'} from Manifund and grantmaking.ai.</p>
    <ol class="intro-steps">
      <li><span><b>Mandate.</b> What you want to change, how AI goes wrong, ticket size, constraints. Most questions can be skipped.</span></li>
      <li><span><b>Challenge.</b> Where you depart from the standard argument, you see who argues it and record dissent or an amendment.</span></li>
      <li><span><b>Pre-commitment.</b> What you would fund today, sealed and time-stamped.</span></li>
      <li><span><b>Diligence.</b> A pipeline, a committee paper per option, an allocation stress-tested.</span></li>
    </ol>
    <div class="intro-foot"><button type="button" class="btn" id="intro-demo">Watch a fictional funder do it</button><span class="plain">About a minute, through the same API.</span></div>
  </div>`;
}

function completeHtml() {
  return `<div class="turn tool"><div class="who">Next</div><div class="txt">The mandate is signed and the pre-commitment record is sealed. The diligence sections are now open.</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><a class="btn primary" href="#/pipeline">Open the pipeline</a><a class="btn" href="#/precommit">Pre-commitment record</a></div></div>`;
}

// ---------- composer ----------
function paintComposer() {
  const s = state.session;
  const lt = lastTool();
  const hideRow = s.stage === 'confirm' || s.stage === 'results';
  $('#compose-row').classList.toggle('hidden', hideRow);
  $('#composer').classList.toggle('hidden', s.stage === 'results');
  const chips = $('#chips');
  chips.innerHTML = s.stage === 'confirm' ? '' : (lt?.chips || []).map((c) => `<button type="button" class="btn sm" data-choice="${esc(c.choice)}">${esc(c.label)}</button>`).join('');
  $$('button', chips).forEach((b) => b.addEventListener('click', () => send({ choice: b.dataset.choice, text: $('#input').value })));
  const fr = s.stage === 'first_read';
  $('#input').placeholder = fr ? 'What would you fund today, and roughly how much?' : s.stage === 'summary' ? 'Correct anything that is wrong or missing…' : 'Answer in your own words…';
  $('#compose-note').innerHTML = fr
    ? '<b>This will be sealed.</b> Your answer is time-stamped before any recommendation is shown, and cannot be edited afterwards.'
    : s.stage === 'grant_size' ? '<b>This one is needed:</b> diligence and the allocation are sized from it. A rough figure is fine.'
      : 'Any question but the ticket size can be skipped. Your words are stored exactly as you write them. Enter sends; Shift+Enter starts a new line.';
  $('#send').textContent = fr ? 'Seal and record' : 'Send';
  $('#send').disabled = state.busy;
  if (!firstPaint && !state.demo && !hideRow && window.matchMedia('(min-width: 1181px)').matches) $('#input').focus({ preventScroll: true });
}

// ---------- the mandate document ----------
const VERDICT = { same: ['concur', 'Concurs with consensus'], partly: ['dissent', 'Noted dissent, in part'], differs: ['dissent', 'Noted dissent'], reject: ['reject', 'Rejects the framing'], skip: ['neutral', 'Not answered'], emphasise: ['concur', 'Concurs, with emphasis'] };
const TSTATUS = { confirmed: ['concur', 'Adopted'], partly: ['dissent', 'Adopted in part'], rejected: ['reject', 'Not adopted'], inferred_unconfirmed: ['neutral', 'Inferred, not confirmed'] };

function words(kind, empty = 'To be stated in the interview.') {
  const list = state.session.statements.filter((x) => x.kind === kind);
  if (!list.length) return `<p class="empty-line">${esc(empty)}</p>`;
  return list.map((x) => `<blockquote class="words ${fresh(x.id)}">${esc(x.text)}<cite>Stated ${esc(timeOnly(x.at))} · verbatim</cite></blockquote>`).join('');
}
function fresh(rawId) {
  if (packMode) return '';
  const id = `${state.session.id}:${rawId}`;
  if (seen.has(id)) return '';
  seen.add(id);
  return firstPaint ? '' : 'm-entry';
}

function positionsHtml() {
  const s = state.session;
  const cards = s.turns.filter((t) => t.card?.type === 'crux');
  if (!cards.length) return '<p class="empty-line">Where the mandate departs from the consensus view on a step, it is recorded here with the source, as concurrence, a noted dissent or an accepted amendment.</p>';
  return cards.map((t) => {
    const c = t.card;
    const ref = (x) => x.ref?.template === c.template && x.ref?.step === c.step;
    const stance = s.statements.find((x) => x.kind === 'crux' && ref(x));
    const reason = s.statements.find((x) => x.kind === 'crux_reason' && ref(x));
    const amend = s.statements.find((x) => x.kind === 'crux_amendment' && ref(x));
    const challenge = s.turns.find((x) => x.sub === 'challenge' && x.ref?.template === c.template && x.ref?.step === c.step);
    const v = amend ? ['concur', 'Accepted amendment'] : stance ? VERDICT[stance.ref?.choice] || ['dissent', stance.ref?.choice ? `Recorded: ${stance.ref.choice}` : 'Recorded in own words'] : ['neutral', 'Under challenge now'];
    return `<div class="position ${stance ? fresh(stance.id) : ''}">
      <div class="ph"><span class="step">${esc(c.step_label)}</span><span class="verdict ${v[0]}">${esc(v[1])}</span></div>
      <div class="tm">${esc(c.template_name)} · challenge ${c.n} of ${c.of}</div>
      <div class="cons"><b>Consensus view.</b> ${esc(c.standard_view)} ${c.source ? `<span class="muted">Source: ${link(c.source.url, c.source.author || c.source.title)}</span>` : ''}</div>
      ${stance && !(stance.ref?.choice === 'same' && /^it doesn.t differ\.?$/i.test(stance.text.trim())) ? `<blockquote class="words sm">${esc(stance.text)}<cite>The funder's position · verbatim</cite></blockquote>` : ''}
      ${challenge ? `<div class="cons"><b>Counter-position put to the funder.</b> <span class="quote">“${esc(challenge.departure.view)}”</span> ${challenge.departure.source ? `<span class="muted">Source: ${link(challenge.departure.source, challenge.departure.source_title || 'link')}</span>` : '<span class="muted">Source: none given; the threat-model library states this counter-position without a citation.</span>'}</div>` : ''}
      ${reason ? `<blockquote class="words sm ${fresh(reason.id)}">${esc(reason.text)}<cite>Reasoning, and what would change the funder's mind · verbatim</cite></blockquote>` : ''}
      ${amend ? `<blockquote class="words sm ${fresh(amend.id)}">${esc(amend.text)}<cite>Amendment: the funder adopted the consensus view after the challenge · verbatim</cite></blockquote>` : ''}
      ${scenarioLink(`If you are wrong about "${c.step_label}" (${c.template_name})`)}
    </div>`;
  }).join('');
}

// Link a recorded position to the allocation scenario that reverses it (once the pipeline exists).
function scenarioLink(label) {
  if (packMode) return '';
  const sc = portfolio()?.scenarios || [];
  const k = sc.findIndex((x) => x.label === label);
  if (k < 0) return '';
  const x = sc[k];
  return `<div class="small no-print" style="margin-top:6px"><a href="#/allocation/s${k + 1}">What rests on this belief</a> <span class="muted">· scenario S${k + 1} reverses it: ${x.holds} of ${x.of} grants hold</span></div>`;
}

function templatesHtml() {
  const s = state.session;
  if (s.funder.templates.length) {
    return `<div class="infer"><span class="infer-label">${s.funder.templates.some((t) => t.id === 'own-chain') ? 'The funder\'s own chain, in their words (no library threat model fitted)' : 'Tool inference, marked by the funder'}</span>${s.funder.templates.map((t) => {
      const v = TSTATUS[t.status] || ['neutral', t.status];
      const lib = state.library?.templateById?.[t.id];
      return `<div style="display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-top:1px solid var(--rule)"><span><b>${esc(templateName(t.id))}</b>${lib?.one_line ? `<br><span class="small">${esc(lib.one_line)}</span>` : ''}${t.status !== 'rejected' ? scenarioLink(`If ${templateName(t.id)} is not a real risk`) : ''}</span><span class="verdict ${v[0]}" style="align-self:start">${esc(v[1])}</span></div>`;
    }).join('')}</div>`;
  }
  const inf = s.inferences.filter((i) => i.kind === 'template_match');
  // A 0% "resemblance" is no match at all: say that once instead of listing every threat model at 0%.
  const real = inf.filter((i) => !/\(match 0%\)/.test(i.text));
  if (inf.length && !real.length) return '<div class="infer"><span class="infer-label">Tool inference, awaiting the funder</span><div>No threat model in the library matches the account closely; the funder marks each one, or describes their own chain.</div></div>';
  if (real.length) return `<div class="infer"><span class="infer-label">Tool inference, awaiting the funder</span>${real.map((i) => `<div>${esc(i.text)}</div>`).join('')}</div>`;
  return '<p class="empty-line">Matched to the threat-model library once the beliefs are stated.</p>';
}

function moneyHtml() {
  const s = state.session;
  const m = s.funder.money;
  const has = s.statements.some((x) => x.kind === 'grant_size' || x.kind === 'budget');
  if (!has) return '<p class="empty-line">Ticket size and annual budget, in the funder\'s words.</p>';
  return `${words('grant_size', 'No ticket size given.')}${words('budget', 'No budget given.')}
    <div class="infer"><span class="infer-label">Tool inference</span>Typical ticket <b class="num">${money(m.typical_grant?.best)}</b> (range ${money(m.typical_grant?.low)} to ${money(m.typical_grant?.high)}) · annual budget <b class="num">${money(m.total_budget)}</b></div>`;
}

function constraintsHtml() {
  const s = state.session;
  const c = s.funder.constraints || {};
  if (!s.statements.some((x) => x.kind === 'constraints')) {
    if (['summary', 'first_read', 'results'].includes(s.stage)) return '<p class="empty-line">No constraints stated.</p>';
    return '<p class="empty-line">Exclusions and must-haves, in the funder\'s words.</p>';
  }
  return `${words('constraints')}${(c.applied || []).length || (c.not_applied || []).length ? `<div class="infer"><span class="infer-label">Tool inference</span>Applied as filters: ${esc((c.applied || []).join('; ') || 'none')}${c.not_applied?.length ? `<br>Noted, not machine-applied: ${c.not_applied.map((x) => `<span class="quote">“${esc(x)}”</span>`).join(', ')}` : ''}</div>` : ''}`;
}

function sealHtml() {
  const fr = state.session.first_read;
  if (!fr) return '<div class="seal pending"><p class="empty-line" style="margin:0;max-width:44ch">What the funder would fund today, recorded and sealed before any recommendation is shown.</p></div>';
  return `<div class="seal ${fresh('first_read')}"><blockquote class="words" style="border:0;padding:0;margin:0;max-width:52ch">${esc(fr.text)}</blockquote>
    <div class="stamp">Sealed ${esc(dateOnly(fr.at))} at ${esc(timeOnly(fr.at))} · before any recommendation was shown · cannot be edited</div></div>`;
}

function paintDoc() {
  $('#mdoc').innerHTML = mandateDoc();
  $('#print-mandate')?.addEventListener('click', () => window.print());
  $('#md-mandate')?.addEventListener('click', downloadMarkdown);
  paintDocScroll();
}

/** The mandate as an HTML string (also used by the board pack, with pack: true for no controls or animation). */
let packMode = false;
export function mandateDoc({ pack = false } = {}) {
  packMode = pack;
  try { return docHtml(pack); } finally { packMode = false; }
}
function docHtml(pack) {
  const s = state.session;
  const signed = !!s.first_read;
  const corr = s.statements.filter((x) => x.kind === 'correction');
  const sec = (no, title, plain, body) => `<section class="doc-sec"><h3><span class="no">${no}</span>${esc(title)}<span class="plain">${esc(plain)}</span></h3>${body}</section>`;
  return `
    <div class="doc-kicker"><span>Investment mandate · Giving policy statement</span><span>${signed ? `Signed ${esc(dateTime(s.first_read.at))}` : 'Draft'}</span></div>
    <h2 class="doc-title">${s.persona ? 'Mandate of the demo funder' : 'The funder\'s mandate'}</h2>
    <div class="doc-meta"><span>Ref. ${esc(s.id)}</span><span>Opened ${esc(dateTime(s.created_at))}</span>${s.persona ? '<span>Fictional funder: scripted answers replayed at speed, so the times are compressed</span>' : ''}<span>Quoted verbatim; tool inferences labelled</span></div>
    ${signed && !pack ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px" class="no-print"><button class="btn sm" type="button" id="print-mandate">Print or save as PDF</button><a class="btn sm" href="/api/sessions/${esc(s.id)}/export" download="thesismap-mandate-${esc(s.id)}.json">Export record (JSON)</a><button class="btn sm" type="button" id="md-mandate">Download as text (Markdown)</button></div>` : ''}
    <div class="doc-body">
    ${sec('1', 'Objectives', 'What the giving should change', words('goal'))}
    ${sec('2', 'Beliefs', 'How it goes wrong, in the funder\'s words', words('worry'))}
    ${sec('3', 'Threat models adopted', 'Library matches the funder confirmed', templatesHtml())}
    ${sec('4', 'Challenges to the consensus view', 'Concurrence, noted dissent or amendment, with sources', positionsHtml())}
    ${sec('5', 'Lessons from past grants', 'Glad and regretted', words('past_grants', 'What separates a grant the funder is glad of from one they regret.'))}
    ${sec('6', 'Ticket size and budget', 'Per grant and per year', moneyHtml())}
    ${sec('7', 'Constraints', 'Exclusions and must-haves', constraintsHtml())}
    ${corr.length ? sec('7a', 'Amendments', 'Corrections the funder made on review, verbatim', words('correction')) : ''}
    ${sec('8', 'Pre-commitment record', 'The first read, sealed', sealHtml())}
    </div>
    ${signed ? `<p class="plain" style="margin-top:28px;padding-top:8px;border-top:1px solid var(--rule-strong)">Adopted by the funder when the first read was sealed, ${esc(dateOnly(s.first_read.at))} at ${esc(timeOnly(s.first_read.at))}. Every quotation above is verbatim; every inference is labelled.</p>` : ''}`;
}
function paintDocScroll() {
  if (state.demo && !firstPaint && state.session?.stage !== 'results') {
    const n = $$('#mdoc .m-entry').pop();
    if (n && window.matchMedia('(min-width: 1181px)').matches) {
      const r = n.getBoundingClientRect();
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (r.bottom > window.innerHeight - 24 || r.top < 0) window.scrollBy({ top: r.top < 0 ? r.top - 80 : Math.min(r.top - 120, r.bottom - window.innerHeight + 48), behavior: reduce ? 'auto' : 'smooth' });
    }
  }
}

// The signed mandate as plain text, for a memo or a board paper elsewhere. Built from the stored words, verbatim.
function downloadMarkdown() {
  const s = state.session;
  const q = (t) => String(t).split('\n').map((l) => `> ${l}`).join('\n');
  const said = (kind) => s.statements.filter((x) => x.kind === kind).map((x) => q(x.text)).join('\n\n') || '_Not stated._';
  const lines = [`# ${s.persona ? 'Mandate of the demo funder (fictional)' : "The funder's mandate"}`, '',
    `Ref. ${s.id} · opened ${dateTime(s.created_at)} · signed ${dateTime(s.first_read?.at)}. Quotations are verbatim; tool inferences are labelled.`, '',
    '## 1. Objectives', '', said('goal'), '', '## 2. Beliefs', '', said('worry'), '',
    '## 3. Threat models adopted (tool inference, marked by the funder)', '',
    ...s.funder.templates.map((t) => `- ${templateName(t.id)}: ${(TSTATUS[t.status] || ['', t.status])[1]}`), '',
    '## 4. Challenges to the consensus view', ''];
  for (const t of s.turns.filter((x) => x.card?.type === 'crux')) {
    const c = t.card;
    const ref = (x) => x.ref?.template === c.template && x.ref?.step === c.step;
    const stance = s.statements.find((x) => x.kind === 'crux' && ref(x));
    const reason = s.statements.find((x) => x.kind === 'crux_reason' && ref(x));
    const v = s.statements.some((x) => x.kind === 'crux_amendment' && ref(x)) ? 'Accepted amendment' : stance ? (VERDICT[stance.ref?.choice] || ['', 'Recorded'])[1] : 'Not answered';
    lines.push(`### ${c.step_label} (${c.template_name}): ${v}`, '', `Consensus view: ${c.standard_view}${c.source?.url ? ` Source: ${c.source.title || c.source.author} <${c.source.url}>` : ''}`, '');
    if (stance) lines.push(q(stance.text), '');
    if (reason) lines.push(q(reason.text), '');
    const amend = s.statements.find((x) => x.kind === 'crux_amendment' && ref(x));
    if (amend) lines.push('Accepted amendment:', '', q(amend.text), '');
  }
  const m = s.funder.money;
  lines.push('## 5. Lessons from past grants', '', said('past_grants'), '', '## 6. Ticket size and budget', '', said('grant_size'), '', said('budget'), '',
    `Tool inference: typical ticket ${money(m.typical_grant?.best)} (range ${money(m.typical_grant?.low)} to ${money(m.typical_grant?.high)}); annual budget ${money(m.total_budget)}.`, '',
    '## 7. Constraints', '', said('constraints'), '');
  if (s.statements.some((x) => x.kind === 'correction')) lines.push('## 7a. Amendments', '', said('correction'), '');
  lines.push('## 8. Pre-commitment record (sealed)', '', s.first_read ? q(s.first_read.text) : '_Not recorded._', '', s.first_read ? `Sealed ${dateTime(s.first_read.at)}, before any recommendation was shown.` : '');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/markdown' }));
  a.download = `thesismap-mandate-${s.id}.md`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
