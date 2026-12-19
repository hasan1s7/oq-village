# OQ 9.5 release gate

The release unit is one hall, one dimension, one exact build. The village does not pass because its mean is high. “Unknown,” “not reproduced,” a looked-at screenshot, self-ratings from a model, and a pill saying live are not verification. A disabled integration does not become a functioning one. Use the report’s individual checks as evidence rather than converting each green square to a numerical score.

## Reproduce

From an exact checkout, with Python Playwright and Chromium installed:

```sh
python tools/hall_quality_gate.py --repo . --build "$(git rev-parse HEAD)" --report /tmp/oq-hall-quality.json
# Add --receipts /path/to/private/build-matched-receipts.json only after independent acceptance.
```

The runner starts the real app server locally in Render-style browser-local mode with shared storage and model calls off, refuses non-fictional bundled cases, uses a fresh Chromium profile for each viewport, and blocks every outbound/non-GET request. On desktop it focuses and activates the actual toolbar and hall controls with the keyboard; on touch it taps the real controls. It checks every registered hall, not a curated success sample. It checks named dialogs, first-tab focus, horizontal fit, truthful empty runtime, a hall-relevant visible control or isolated local prompt, the worked example’s answer and proof criterion, and read-only behavior. It does not crawl live integrations or consume tokens.

Exits: **0** every hall passed; **1** at least one observed failure; **2** no observed failure but some acceptance remains blocked. A room that could not open has blocked downstream checks, not green checks. Hall-specific controls can open without proving the task is useful. Planned mode differences (e.g. no jobs in Nobel Hall) do not excuse false runtime claims, unreadable content, or navigation barriers. No manual dimensions are marked “N/A” simply to get a green result.

## Independent evidence and scoring

Run on the exact build named in the receipts. Copy the report's content fingerprint into the receipts: it pins the exact frontend, backend and fixture bytes, including for an uncommitted candidate. Store receipts privately; the repo contains the runner and fictional examples only. Never put case text, tokens or user identifiers in shared receipts. JSON shape:

```json
{
  "build": "<exact commit or content identifier>",
  "fingerprint": "<content_fingerprint from the audit report>",
  "halls": {
    "<hall id>": {
      "<dimension>": {
        "reviewer": "<independent reviewer identifier>",
        "score": "<numeric score, 0–10; not a string>",
        "evidence": "<non-sensitive observation or private receipt reference>",
        "fixture_or_session": "<test fixture/version or private session reference>",
        "observed_at": "<ISO timestamp>"
      }
    }
  }
}
```

The machine gate synthesizes no scores. Score below 9 if a material part of the intended task requires help, is misleading, or is brittle; 9 to 9.5 when the clean task works but there is measurable friction or an unresolved edge; above 9.5 only when the reviewer completes the primary and edge fixture without material surprise and states what was checked. Missing evidence remains blocked. A reviewer’s note does not turn an automated failure green.

| Dimension | Evidence required above 9.5 |
|---|---|
| outcome | A person unfamiliar with the hall does its intended job without coaching, can identify the resulting artifact or next action, and can explain what it does not do. |
| differentiation | Compare with a generic Ask/board on the same fixture, same budget. The hall exposes a materially better artifact, choice, or error caught; a differently named prompt is not enough. |
| accessibility_manual | Keyboard and at least one actual screen reader complete the task; include focus order/return, visible labels, zoom/reflow, contrast, and touch targets. A Playwright role alone is not this. |
| visual_quality | Mobile and desktop review of hierarchy, egress cues, content fit, consistency with Village, legibility inside the room, and motion/reduced-motion handling. |
| operating_reliability | Exercise realistic duration, interruption/restart, degraded and denied handling, and accurate persistent vs local states. For a read-only room, verify safe, interruption-free reading and recovery; for work surfaces verify real lifecycle receipts in an authorized isolated integration. |

## One candidate outcome per room

Use fictional inputs by default. Do not automatically trigger external communications, spend, production edits, or other high-impact effects.

| Room | Completion and counterexample |
|---|---|
| Observatory | Compare two public source claims; contradictions remain visible, and a private case is never included. |
| Library | Separate original passage, literal gloss, and contextual alternative without inventing a citation. |
| Pedagogue | Convert a fictional syllabus into dated prerequisites and identify what the source has not specified. |
| Quant workshop | Register one baseline, outcome, and blind comparison before reading experimental outcomes. |
| Quant lab | Run a seeded sensitivity check and find an assumption that flips the verdict. |
| Mathematics | Expose the first unsupported lemma of a benign proof or supply a checkable counterexample. |
| Nabu | Reopen the same phrase occurrence and distinguish assistance from an unaided answer. |
| SWE | Reproduce a benign UI bug on a disposable fixture; verify the before/after behavior with a test. |
| Verification | Verify exactly one result at its actual destination; a ready artifact alone is not a confirmed delivery. |
| Sprint | Select one time-boxed, finishable task with a done condition and a deliberately rejected nice-to-have. |
| Copper Kettle | Find a low-friction break and return without creating a case or recording fictional productivity. |
| Chimera | Prioritize conflicting fictional cases and route one next step without pretending all halls ran. |
| Village square | Invite a counterexample, preserve disagreement, and identify the smallest repair. |
| Council cottage | Review a fictional draft while “not sent” remains accurate and no third party is contacted. |
| Market | Separate interest, booked work, and cleared cash on a fictional deal. |
| Diwan | Separate stated facts, inference, values and logistical uncertainty; preserve strongest dissent. |
| Jasmine Tea Garden | Open a private reflective space without importing task or commerce context. |
| Hall of Artists | Explore and pause the gallery, then compare two visual approaches against a specific brief. |
| Maestro | Start, switch, pause and stop a playlist; playing an instrument does not lose the piece unintentionally. |
| Citadel | Identify a defensive failure or unsafe permission in a fictional flow and document mitigation; no attacks. |
| Vault | Trace evidence to a known run, distinguish a stale unknown from completed work, and recover receipt provenance. |
| Recovery | Resume a fictional interrupted task once, without duplicate side effects or overriding new owner edits. |
| Majlis al-Akhlaq | Identify affected people and one red line; leave genuine ethical disagreement explicit. |
| Hanash home | Keep a personal prompt separate from case and financial context; return without side effects. |
| Nobel Hall | Choose a wing, open a sourced exhibit, explain the actual contribution and return without mistaking an exhibit for an agent. |

