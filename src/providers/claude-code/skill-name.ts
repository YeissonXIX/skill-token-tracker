/**
 * Skill name helpers. The `plugin:skill` slug normalization follows nateherkai/token-dashboard
 * (https://github.com/nateherkai/token-dashboard, MIT, (c) 2026 Nathan Herkelman).
 */

/** Trims, drops a leading slash and collapses `plugin:plugin` to `plugin`. */
export function normalizeSkillName(raw: string): string {
  const name = raw.trim().replace(/^\/+/, '');
  const [plugin, skill, ...rest] = name.split(':');
  if (plugin && skill !== undefined && rest.length === 0 && plugin === skill) return plugin;
  return name;
}

const BASE_DIRECTORY = /^Base directory for this skill:\s*(.+)$/m;

/** Last path segment of the `Base directory for this skill:` line, or null. */
export function skillNameFromBaseDirectory(text: string): string | null {
  const directory = BASE_DIRECTORY.exec(text)?.[1]?.trim();
  if (!directory) return null;
  const segments = directory.split(/[\\/]/).filter((s) => s.length > 0);
  const last = segments[segments.length - 1];
  return last && last.toLowerCase() !== 'skill.md' ? last : (segments[segments.length - 2] ?? null);
}
