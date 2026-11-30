// ThesisMap Console: boot. Plain ES modules, no build step.
import { mountShell, route } from './shell.js';
import { state, loadStatus, loadLibrary, openSession } from './api.js';
import { store } from './util.js';

mountShell();
(async () => {
  await Promise.all([loadStatus().catch((e) => console.warn('status unavailable', e)), loadLibrary().catch((e) => console.warn('library unavailable', e))]);
  const id = store.get('thesismap.session');
  if (id) { try { await openSession(id); } catch { store.del('thesismap.session'); } }
  void state;
  await route();
})();
