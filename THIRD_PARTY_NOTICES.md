# Third-party notices

Skill Token Tracker ports algorithms and patterns from the following MIT-licensed projects.
No code is copied verbatim; each port is reimplemented in TypeScript and credited at the use site.

| Project | Copyright | What is reused | Where |
|---|---|---|---|
| [camtrik/agent-trail](https://github.com/camtrik/agent-trail) | (c) 2026 camtrik and contributors | Complete-line byte range reader; file cursor with inode / parser version and full re-parse fallback; per-request usage merge (max per channel) | `src/collection/jsonl-reader.ts`, `src/collection/file-cursor.ts`, `src/core/usage/merge-request.ts` |
| [pierrebelin/claude-code-token-usage](https://github.com/pierrebelin/claude-code-token-usage) | (c) 2026 Pierre Belin | Context-growth causal attribution, segment detection (compaction / rewind), cost-state as authoritative counter | `src/core/attribution/causal.ts`, `src/core/attribution/reconciliation.ts` |
| [nateherkai/token-dashboard](https://github.com/nateherkai/token-dashboard) | (c) 2026 Nathan Herkelman | Tool input field used as label per tool; `plugin:skill` slug normalization | `src/providers/claude-code/tool-label.ts`, `src/providers/claude-code/skill-name.ts` |

The UI components in `src/components/ui/` were generated with [shadcn/ui](https://ui.shadcn.com)
(MIT, (c) 2023 shadcn) and adapted to this project's design tokens. They build on Radix UI,
Tailwind CSS, class-variance-authority and Lucide icons, each under its own open-source license.

## MIT License (applies to each project above)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software
and associated documentation files (the "Software"), to deal in the Software without
restriction, including without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or
substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING
BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
