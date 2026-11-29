# Instrumenting a skill with step markers

Step markers let Skill Token Tracker measure each step of a skill exactly.
They cost about 5 output tokens per step and add no model requests.

## 1. Mark each step in SKILL.md

Put a marker in front of every step. The id is lowercase, with letters, digits and dashes.

```markdown
1. `[step: verify-branches]` Verify branches — …
2. `[step: sync-changes]` Synchronize changes — …
3. `[step: analyze-changes]` Analyze changes — …
4. `[step: create-commit]` Create commit — …
5. `[step: create-pr]` Create Pull Request — …
```

## 2. Add this paragraph once, at the end of SKILL.md

```markdown
Step markers: when you begin a step, write its marker exactly as shown, alone on a line, in the same message as that step's tool calls. If one message covers several steps, write every marker. Write `[step: end]` alone on a line before the final summary.
```

Keep the wording: it lets the model combine steps in one message when that is natural,
so instrumentation does not add requests. Combined steps are reported together.

## What the tracker does with them

- Declared steps are read from the SKILL.md content stored in the transcript at run time,
  so editing SKILL.md later does not change past runs. A changed step list is a new skill version.
- A step that runs twice, or out of order, is shown as several occurrences and flagged.
- A declared step without a marker is shown as **No marker**, not as skipped: its work, if
  any, is counted inside the neighbouring step, which is then marked *Estimated*.
- Markers from a skill invoked by another skill are attributed to the inner skill.

## Why not hooks or a tool

Hooks do not know which step the model is in, and do not receive token usage. A marker tool
(Bash `echo`, MCP) would add a tool call, a tool result and often a permission prompt. A text
line is the cheapest signal the model can emit in the same request as the step's work.
