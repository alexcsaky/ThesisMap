# Elicitation research: drawing out a funder's values and beliefs

*Prepared 29 November 2026 for the ThesisMap prototype. Bounded review (~30 searches). One page was opened in full (Anthropic Interviewer); all other links were seen in search results with abstracts or summaries, not read in full. Treat effect sizes as indicative.*

## 1. Summary

The best-supported pattern across survey methodology, expert elicitation and recent LLM interviewer studies is: ask open questions first and structure afterwards; get the person's own judgement on record before showing them anyone else's (anchoring and social-influence effects are robust); reflect their words back accurately and check them; and keep sessions short (10 to 15 minutes). LLM interviewers can match human ones on data quality and are rated highly. Two warnings: LLMs are measurably sycophantic (and users prefer it), and they are persuasive (opinionated assistants shift views unnoticed; AI dialogue durably changes beliefs). The design must guard against both agreeing too readily and quietly steering towards the template library's "standard" view. Crux-finding is useful as a conversational move, but evidence that it resolves disagreement is weak.

## 2. Methods reviewed

**Collective Constitutional AI (Anthropic and CIP, 2023).** About 1,000 Americans contributed 1,127 statements and 38,252 votes on Polis; the output was used as a constitution to train a model. Evidence is of feasibility, not elicitation quality. https://www.anthropic.com/research/collective-constitutional-ai-aligning-a-language-model-with-public-input ; https://arxiv.org/abs/2406.07814

**Moral Graph Elicitation (Klingefjord, Lowe and Edelman, Meaning Alignment Institute, 2024).** A chatbot interviews people about what they attend to when making a choice, distils this into "values cards", then asks which value is wiser in a given context. With 500 Americans, 89.1% said they felt well represented. Authors' own figures, no comparison arm; relevant because it turns open talk into user-endorsed structured cards. https://arxiv.org/abs/2404.10636

**GATE: Generative Active Task Elicitation (Li, Tamkin, Goodman and Andreas, 2023; ICLR 2025).** The LM asks users open-ended questions to learn their preferences. Across three domains, this produced more informative specifications than prompts the users wrote themselves or labelled examples. Moderate evidence, from small user studies. https://arxiv.org/abs/2310.11589

**STaR-GATE (Andukuri et al., COLM 2024).** Fine-tunes a "questioner" to ask clarifying questions, tested against simulated personas. After training, its responses were preferred on 72% of tasks. Synthetic evidence only; notes that preference tuning erodes question-asking. https://arxiv.org/abs/2403.19154

**AI conversational interviewers.** Xiao et al. (2020; ~600 people): a chatbot survey drew more engaged, relevant and deeper open answers than a web form. https://arxiv.org/abs/1905.10700. Wuttke et al. (2024; small pre-registered RCT): AI and human interviews gave comparable data quality. https://arxiv.org/abs/2410.01824. Anthropic Interviewer (December 2025): 1,250 interviews of 10–15 minutes from human-reviewed plans; 97.6% rated satisfaction ≥5/7 and ~97% said it captured their views. Authors flag demand effects and selection bias. https://www.anthropic.com/research/anthropic-interviewer. Cautions: low LLM–human agreement rating responses (Daepp et al.; https://arxiv.org/html/2309.10187v3); AI interviewing polarised follow-up attitudes in an Ohio State experiment (https://democracyinstitute.osu.edu/sites/default/files/2025-10/General_Specific_Full%20copy.pdf); conversational probing reduced acquiescence (NORC; https://arxiv.org/abs/2504.13908).

**Polis, Talk to the City, Habermas Machine.** Polis and Talk to the City cluster many people's statements; Talk to the City grounds claims in verbatim quotes and lets participants flag misclassifications. https://arxiv.org/html/2306.11932v1 ; https://talktothe.city (not opened). The Habermas Machine (Tessler et al., Science 2024; N = 5,734) wrote group statements preferred over human mediators' and views converged, but it was no better at including minority positions and optimises for agreement. https://deepmind.google/research/publications/ai-can-help-humans-find-common-ground-in-democratic-deliberation/

**Double crux (CFAR) and crux-finding.** A crux is a belief whose change would change your conclusion; double crux seeks shared ones. Evidence is anecdotal and critics say real double cruxes are rare (https://www.lesswrong.com/posts/exa5kmvopeRyfJgCy/double-crux-a-strategy-for-mutual-understanding ; https://www.lesswrong.com/posts/nm6XuC9CzNBrthpPB/contra-double-crux). In the Forecasting Research Institute's adversarial collaboration on AI risk, neither side updated much, and the top crux closed only about 5% of the gap (https://forum.effectivealtruism.org/posts/orhjaZ3AJMHzDzckZ/results-from-an-adversarial-collaboration-on-ai-risk-fri). I could not find Forethought work that elicits funders' strategies. The closest is FAR AI's 17 semi-structured expert interviews on how AI goes wrong (https://far.ai/post/2024-05-bpais).

**Structured expert judgement (Delphi, IDEA, SHELF, Cooke's classical model).** All four separate private individual judgement from group exposure. IDEA (Investigate, Discuss, Estimate, Aggregate) asks for lowest, highest and best estimates before and after discussion (https://pmc.ncbi.nlm.nih.gov/articles/PMC6014637). SHELF uses a facilitator and quantile or "roulette" elicitation (https://shelf.sites.sheffield.ac.uk/). Cooke's model weights experts by calibration on seed questions, and across 49 studies it beats equal weighting, though less so out of sample (https://www.hsph.harvard.edu/wp-content/uploads/sites/1273/2019/09/Cooke-Marti-Mazzuchi-2019.pdf). Delphi's accuracy advantage is contested, and part of its "consensus" comes from conformity (https://www.academia.edu/121952321/An_evaluation_of_Delphi).

**Cognitive interviewing (Willis).** Think-aloud plus verbal probing ("what did you take 'misuse' to mean?"), used to check whether people understood a question as intended. Analysis is impressionistic, and probing makes data interviewer-driven. https://www.census.gov/content/dam/Census/library/working-papers/2005/adrm/rsm2005-02.pdf

**Laddering and means-end chains (Reynolds and Gutman, 1988).** Repeated "why does that matter to you?" moves from concrete attributes to consequences to values. Established in marketing; depends on skilled interviewers. https://is.muni.cz/el/1456/jaro2013/MPH_MVPS/39278324/LadderingTheoy_original.pdf ; https://nsuworks.nova.edu/tqr/vol11/iss4/1

**Repertory grid (Kelly).** People compare concrete elements ("how are these two alike and different from a third?") to surface their own constructs instead of the researcher's. Reliability varies by domain and the method is not standardised. https://edutechwiki.unige.ch/en/Repertory_grid_technique

**Motivational interviewing: reflective listening.** In coded sessions, open questions and complex reflections are followed by more client elaboration, and closed questions and giving information by less (https://pubmed.ncbi.nlm.nih.gov/29659707/). The "2 to 3 reflections per question" rule is practice guidance, not tested. Related evidence: repeating a customer's words verbatim earned waitresses larger tips than not repeating them (van Baaren et al., 2003), and reportedly more than paraphrasing in a 2004 follow-up I could not confirm (https://www.nature.com/articles/news030630-8).

**Anchoring and independence.** Anchoring on available numbers is robust (Tversky and Kahneman, 1974; https://pubmed.ncbi.nlm.nih.gov/17835457/). In judge–advisor studies, people shift towards advice even when told it is useless (https://www.psych.uni-goettingen.de/de/ecosop/publikationen/publications-folder/schultze-et-al-2017). Seeing others' estimates narrows a group's judgements without improving accuracy (Lorenz et al., PNAS 2011; https://pmc.ncbi.nlm.nih.gov/articles/PMC3107299).

**Sycophancy and persuasion.** RLHF assistants match users' stated views, and humans prefer it (Sharma et al., ICLR 2024; https://arxiv.org/abs/2310.13548). Across 11 models AI affirmed users 49% more than humans did, raising users' conviction and trust (Cheng et al.; https://arxiv.org/abs/2510.01395). Co-writing with an opinionated model shifted users' expressed views (Jakesch et al., CHI 2023; https://arxiv.org/abs/2302.00560). GPT-4 dialogues reduced conspiracy belief by about 20% for at least two months (Costello et al., Science 2024; https://www.eurekalert.org/news-releases/1057167).

**Question design.** Open questions give richer, often more valid answers, while closed lists constrain answers and are sensitive to option order; open "why" follow-ups to closed items are recommended (Schuman and Presser; https://www.poynter.org/educators-students/2017/pros-and-cons-of-open-ended-or-closed-poll-questions/). Longer surveys reduce how many people start and degrade late answers: shorter open responses and more uniform ticking (Galesic and Bosnjak, 2009; https://ojs.ub.uni-konstanz.de/srm/article/view/8348/7667). Asking people to "consider the opposite" reduced biased assimilation more than asking them to be fair (Lord, Lepper and Preston, 1984; https://www.causeweb.org/cause/node/7638).

## 3. What we will adopt

- **A1 Open first, structure second.** Each topic opens with an open question, followed by at most one structured follow-up (range, choice or confirmation).
- **A2 Their causal story before any template.** Capture "how do you think AI goes wrong?" before showing any threat model or naming a template.
- **A3 Verbatim capture.** Store the funder's exact text with turn ID and timestamp; the map shows their quotes. Tool paraphrases are stored separately and never overwrite quotes.
- **A4 Reflect, then check.** Before each new question, give a one-sentence reflection that reuses their key phrases, and offer a "not quite" correction. At most one question per turn.
- **A5 Ranges, not points.** Typical grant size and total budget are elicited as low, high and best guess (IDEA style). Constraints are elicited as free text.
- **A6 Light laddering for values.** Ask "why does that matter to you?" at most twice per thread, to link what they want to change to underlying values.
- **A7 Concrete contrast.** Ask for one grant they would be glad to have made, one they would regret, and what separates them (repertory-grid style).
- **A8 One crux at a time.** Surface a single divergence per turn, phrased as "what would change your mind about this step?"
- **A9 Show the standard argument and invite the difference.** Use the form "This step is usually argued as X (source). How does your view differ, if at all?" Never ask whether they agree. "It doesn't differ" and "I reject this framing" are first-class answers.
- **A10 Neutral stance.** No praise, agreement or evaluative language ("great point", "exactly"). The tool does not argue for the template or against the funder. Pushback is limited to A9.
- **A11 First read before recommendations.** Ask "what would you fund today, and roughly how much?" before any recommendation appears. The answer is stored as an immutable, timestamped first read for the before/after comparison.
- **A12 Label inferences.** Every template match, value tag or extracted crux is shown as "Tool inference", styled distinctly, and linked to the quote(s) it rests on.
- **A13 Funder can veto.** Every template match can be rejected or edited, or replaced with "none fit, use my own chain". Their own chain is saved as a custom map.
- **A14 Short session.** 8–12 funder turns (~10–15 minutes), visible progress, any question skippable.
- **A15 Closing check.** Show a summary of the map in their own words and ask "what's wrong or missing?" Corrections are stored verbatim.

## 4. What we will not do, and why

- **Optimise for agreement** (Habermas-style). The goal is clearer judgement, not consensus, and AI dialogue demonstrably shifts beliefs.
- **Show templates, recommendations or other funders' choices first.** Anchoring holds even for advice labelled useless.
- **Open with a multiple-choice worldview quiz.** Closed lists constrain answers and are sensitive to option order. They would import the library's framing.
- **Store only paraphrases or "tidy" the funder's words.** That loses ownership and introduces LLM error, which is low-reliability per Daepp et al.
- **Use MI-style affirmations or steering.** Affirmations look like sycophancy, and MI's goal of eliciting "change talk" is steering by design.
- **Run Cooke calibration or multi-round Delphi.** Too heavy, no seed questions, and Delphi consensus is partly conformity.
- **Run full double crux.** It needs two parties, and real double cruxes are rare. We borrow only the "what would change your mind" move.
- **Infer hidden values or psychological profiles beyond what was said,** or present the map as representative of funders generally.

## 5. Open questions for later evaluation

1. Does the A9 pushback move funders towards the template (persuasion) or entrench them (reactance)? Compare first read, final choice and a no-pushback arm.
2. Does recording a first read (A11) make funders less open to useful recommendations? Effortful initial estimates reduce how much people weight advice.
3. Do funders feel represented? Use an MGE-style "did this capture your view?" item, and check quote fidelity on the map.
4. How sycophantic is the interviewer in practice? Test with simulated personas holding contrarian or under-argued views and count agreement and praise.
5. How reliable is the template matching? Compare it with human coders, given low LLM–human agreement in prior work.
6. Whose "standard argument" is in the library? Audit sources for framing bias.
7. What is the right turn count? Measure drop-off and answer length by turn, against Galesic and Bosnjak's late-question degradation.
8. Do demand effects (an AI asking about AI) distort answers, as Anthropic Interviewer warns?
