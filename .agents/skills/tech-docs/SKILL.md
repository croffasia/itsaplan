---
name: tech-docs
description: Rules and boundaries for this project's technical documentation in docs/, docs/dev/ and README files. Use before you write, edit, shorten or review any doc section. Not for code comments (tidy skill), AGENTS.md files (docs/dev/agents-md.md), interface text, commit messages or release notes.
---

# Technical documentation

A doc states facts a reader needs and cannot get from the product or the code at a glance.
Every sentence must carry such a fact. The writing style in the root `AGENTS.md` applies too.

## 1. Pick the type of the section

One section has one type. Do not mix types. Link to the other type instead.

| Type | Answers | Contains | Example in this repo |
| --- | --- | --- | --- |
| Reference | "What does it do, what are the limits?" | Behaviour, limits, defaults, conditions, errors, who may do what | `docs/dev/*.md` sections on limits, access, retries |
| How-to | "How do I get X done?" | Prerequisites, then numbered steps, each one action | `docs/self-hosting.md`, `docs/runner.md` setup |
| Explanation | "Why is it built this way?" | The constraint or decision, and the alternative considered and rejected, with the reason | A design section in `docs/dev/` |

- Reference is neutral and exact. No advice, no opinion, no story.
- A how-to has no background. It links to the reference for options.
- An explanation has no steps and no option lists.

## 2. What a doc must contain

- The fact the reader needs, in the first sentence of the section.
- Exact values with units: "2,000 characters", "60 seconds", "0 for no limit".
- Every condition and exception that changes the result: "for a queued run", "unless the answer limit is 0".
- Who does it: the api, the runner, the worker, the admin, the member. Name the actor in each sentence.
- Defaults and who can change them.
- For a how-to: prerequisites first, then steps in order, then how to check the result.

## 3. What a doc must not contain

Each item below is a hard boundary. Delete the text, or rewrite it as in "Good".

| Do not write | Bad | Good |
| --- | --- | --- |
| Code description: constant, function, class or SQL names, algorithm steps, line-level logic | "`agents/core/answer-limit.ts` cuts it with Postgres `left()`." | "The start of the answer is saved." |
| File paths, except a file the reader must open or change to act | "`TOOL_TEXT_LIMIT` in `agents/model.ts`: 32,000" | "32,000 characters" |
| Expected correctness, the absence of a bug, normal behaviour | "A cut does not split an emoji." "Errors are handled correctly." | Delete it. |
| Edit history and time words: now, currently, new, no longer, previously, still, yet | "The runner sends the whole answer and does not cut it." | "The runner sends the whole answer." |
| "Not X, but Y" contrasts with a state that does not exist | "The limit is applied by the server, not the runner." | "The api applies the limit." |
| Plans and promises | "Support for workflows is planned." | Delete it. A plan goes to the tracker. |
| Text about the document | "This section describes the limits." | Start with the first fact. |
| Filler, hedges, marketing | simply, easily, just, note that, it is important to, basically, powerful, seamless, robust | Delete the word. |
| Repetition of the heading or of a fact already on the page | "## Size limits. These are the size limits…" | Start with the first fact. |
| Facts you did not check in the code or in another doc | A guessed default or option | Read the code. If you cannot check it, ask. |
| Metaphor and personification | "The runner wants…", "data lives in Postgres" | "The runner requires…", "data is stored in Postgres" |
| Real secrets, hosts or personal data in examples | A real API key, a real domain | `<api-key>`, `plan.example.com` |
| What this build does not have: another edition's limits or features, extension hooks | "The workspace ceiling of a hosted build." "Agents take no seat." | Delete it. |
| What the interface shows at a glance: the order of a list, a badge, a label, a one-time notice | "The dialog lists the recommended integrations first." | Delete it. |
| The API reference: routes, parameters, response fields, already in the OpenAPI spec | A table of `GET` routes with their query fields | Name a route only where the reader must call it. The names of settings, fields and permissions the reader uses stay. |

The deletion test: remove the sentence. If the reader loses no fact they need to use, run,
change or support the product, the sentence was water. Delete it. A sentence that follows from the
one before it is water too: "Its roles in two projects can differ" after "a role in each project".

## 4. Language

- One idea per sentence. A sentence has at most 25 words.
- Active voice, simple present tense: "The api saves the start of the answer."
- One term for one thing on the whole page. Do not rotate synonyms ("run", "job", "task").
- Define a term the first time it appears, or link to its definition.
- No unclear "it", "this", "that". Put the noun.
- Three or more parallel items or conditions go in a list. Parallel facts with the same fields
  (limit, default, what is kept) go in a table.
- Headings in sentence case. A heading names the topic: "Size limits", not "Overview".
- Link text says where it goes: "see [Deploy stack](deploy-stack.md)", never "click here".
- Code font only for text the reader types or sees literally: commands, settings, env vars, fields.

## 5. Structure

- One topic per section. A section of more than about 6 sentences on two topics is split.
- Order: one or two lead sentences that say what the thing is, then how it works, then
  limitations last.
- A list holds one topic. A list on several topics is split into groups under `###` headings.
  What the thing does not do or show goes in a group named "Limitations".
- One fact per list item. An item with two facts on two topics becomes two items.
- One source of truth. A fact is stated once. Other pages link to it.
- A doc lives next to what it documents: a subsystem in `docs/dev/<subsystem>.md`, an operator task
  in `docs/<topic>.md`, a package in its own `README.md`.
- Incorrect docs are worse than missing docs. When code changes a documented fact, change the doc
  in the same change.

## 6. Process

1. Name the reader (developer of this repo, operator, end user) and the type of the section.
2. Name the 2 to 4 ideas the reader must take away from the section. Write only those.
3. Search the other docs for the topic. If another doc owns it, move the facts there and link to it.
4. Collect the facts from the code. Check each value, default and condition there. Take an access
   rule from the route guard or the query, not from a comment or the old text of the doc.
5. Write the facts. Use a list or a table where section 4 asks for it.
6. Run section 3 on every sentence, then the deletion test.
7. Read the result against the current code once more.
8. After you delete or rename a section, search the repo for links to it and fix them.
9. Run section 7 on the whole section, not only on the lines you changed, before you show it.

## 7. Final check

- [ ] The section carries the ideas named in step 2 of section 6, and nothing else.
- [ ] Each sentence carries a fact the reader needs.
- [ ] No constant, function, SQL or file name that the reader does not act on.
- [ ] No time words, history, plans, self-reference, filler or claims of correctness.
- [ ] Every value has a unit, every rule has its conditions and exceptions.
- [ ] One term per thing, no unclear pronouns, sentences of 25 words or less.
- [ ] No fact the interface or the OpenAPI spec already shows.
- [ ] Every fact matches the current code.
- [ ] No link points to a deleted or renamed section.

Based on: Diátaxis (diataxis.fr), Write the Docs principles, Google developer documentation style
guide (timeless documentation, technical writing), GitLab documentation style guide.
