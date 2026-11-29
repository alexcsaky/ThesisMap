// Optional demo persona: a fictional, pre-filled funder that runs the whole flow in about two minutes.
// The UI plays this script through the same API a real funder uses; nothing is short-circuited.
// Sessions created this way are tagged persona: "demo" in the decision log so they can be filtered out.
import { newSession, advance } from './elicitation.js';

export const PERSONA = {
  id: 'demo',
  name: 'Demo funder (fictional)',
  description: 'An individual donor giving about $400k a year, worried about deceptive AI and lab racing. Fictional, for demonstration only.',
  answers: {
    goal: 'I want to make it less likely that we lose control of AI systems that are smarter than us. In five years I would like there to be reliable ways to tell whether a model is hiding what it is really doing.',
    worry: 'My worry is that labs train models that look aligned in testing but have learned to pretend, because pretending gets rewarded. Then they are deployed widely, given access to code and money, and start pursuing their own goals once nobody can check them. Competition between labs means nobody slows down to verify.',
    worry_more: 'I am less worried about a sudden intelligence explosion than about a slow handover where we can no longer check what the systems are doing.',
    crux: [
      { choice: 'differs', text: 'It differs. I do not think this needs a big jump in capability; I think it can emerge gradually in systems like today\'s.' },
      { text: 'Because current models already show sandbagging and situational awareness in evaluations, so I expect it to show up early. That makes evaluations and interpretability more valuable now, not later. Clear evidence that these behaviours vanish with scale would change my mind.' },
      { choice: 'same', text: '' },
      { choice: 'partly', text: 'Partly. I accept the mechanism but I think the timeline is longer than people say.' },
      { text: 'Since deployment decisions are slow inside big companies, I expect years rather than months between capability and wide deployment. A lab shipping autonomous agents into critical systems within a year would change my mind.' },
      { choice: 'same', text: '' },
      { choice: 'same', text: '' },
      { choice: 'same', text: '' },
    ],
    past: 'Glad: a small early grant to a researcher who went on to build a widely used evaluation. Regret: a large grant to a team with a great idea and no track record who could not hire. What separates them is whether the team had already shipped something.',
    grant_size: '$15k to $100k, usually about $40k',
    budget: 'About $400k this year',
    constraints: 'No lobbying. Maximum ask $250k.',
    first_read: 'I would fund interpretability work on detecting deception, maybe $50k, and an evaluations project on sandbagging. Possibly a fellowship for new alignment researchers.',
  },
};

/** Next scripted input for the current stage (used by the UI autoplay and by runPersona). */
export function personaInput(s, cruxIndex) {
  const a = PERSONA.answers;
  switch (s.stage) {
    case 'goal': return { text: a.goal };
    case 'worry': return { text: a.worry };
    case 'worry_more': return { text: a.worry_more };
    case 'confirm': {
      const opts = s.turns.at(-1)?.card?.options || [];
      const statuses = {};
      opts.forEach((o, i) => { statuses[o.id] = i === 0 ? 'fits' : i === 1 ? 'partly' : 'no'; });
      return { statuses, text: '' };
    }
    case 'crux': return a.crux[Math.min(cruxIndex, a.crux.length - 1)];
    case 'past': return { text: a.past };
    case 'grant_size': return { text: a.grant_size };
    case 'budget': return { text: a.budget };
    case 'constraints': return { text: a.constraints };
    case 'summary': return { choice: 'ok', text: '' };
    case 'first_read': return { text: a.first_read };
    default: return null;
  }
}

/** Server-side run of the whole script (for tests and the integration API). */
export async function runPersona() {
  const s = newSession({ persona: PERSONA.id });
  let crux = 0, guard = 0;
  while (s.stage !== 'results' && guard++ < 60) {
    const inp = personaInput(s, crux);
    if (s.stage === 'crux') crux++;
    await advance(s, inp);
  }
  return s;
}
