// One shared state object, plus the library index. Views read from here and re-render their own region.
import { api } from './util.js';

export const state = {
  status: null,     // GET /api/status
  library: null,    // GET /api/library, indexed
  session: null,    // the session being shown
  results: null,    // GET /api/sessions/:id/results
  statuses: {},     // template confirm choices in progress
  demo: false,      // demo persona running
  fast: new URLSearchParams(location.search).has('fast'), // UI check: quicker persona pacing
  stepRefs: {},     // 'template:step' -> { id, label } for cross-references to section 2
};

export async function loadStatus() { state.status = await api('/api/status'); return state.status; }

export async function loadLibrary() {
  if (state.library) return state.library;
  const lib = await api('/api/library');
  state.library = { ...lib, templateById: Object.fromEntries(lib.templates.map((t) => [t.id, t])), interventionById: Object.fromEntries(lib.interventions.map((i) => [i.id, i])) };
  return state.library;
}

export const tname = (id) => (id === 'own-chain' ? 'Your own chain' : state.library?.templateById?.[id]?.name || id);
