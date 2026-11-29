/** Preview sanitization rules: docs/claude-code-format.md ("User record classification"). */

const PROMPT_PREVIEW_LENGTH = 120;
const NARRATION_PREVIEW_LENGTH = 80;

export function stripTags(text: string): string {
  return text
    .replace(/<ide_opened_file>[\s\S]*?<\/ide_opened_file>/g, '')
    .replace(/<ide_selection>[\s\S]*?<\/ide_selection>/g, '')
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '')
    .replace(/<pasted_content\b[^>]*>[\s\S]*?<\/pasted_content\b[^>]*>/g, '[pasted]');
}

export function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Prompt preview: tags stripped, whitespace collapsed, 120 chars. Never the full text. */
export function promptPreview(text: string): string {
  return collapseWhitespace(stripTags(text)).slice(0, PROMPT_PREVIEW_LENGTH);
}

const STEP_LINE = /^\s*\[step:\s*[a-z0-9][a-z0-9-_.]*\]\s*$/i;

/** First non-empty line that is not a step marker, 80 chars; null when there is none. */
export function narrationPreview(text: string): string | null {
  for (const line of stripTags(text).split(/\r?\n/)) {
    if (line.trim().length === 0 || STEP_LINE.test(line)) continue;
    return collapseWhitespace(line).slice(0, NARRATION_PREVIEW_LENGTH);
  }
  return null;
}
