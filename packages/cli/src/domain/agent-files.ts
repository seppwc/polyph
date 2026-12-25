const SECTION_START = "<!-- polyph:start -->";
const SECTION_END = "<!-- polyph:end -->";

/** Where `polyph digest --write` puts the digest for agents to read. */
export const DIGEST_FILE = "llms.txt";
export const AGENTS_FILE = "AGENTS.md";

const AGENTS_SECTION = `${SECTION_START}
## Polyph

This app uses Polyph. Components are \`*.polyph.tsx\` files. Read [\`${DIGEST_FILE}\`](./${DIGEST_FILE}) for the API, one example per concept, and what this app defines.

- Before editing a component, run \`polyph digest --for <file>\`.
- After editing, run \`polyph check --fix --strict\`, then \`polyph test\`. Both take \`--json\`.
- \`polyph explain <code>\` shows what a POLYPH code means, with code that fixes it.
- \`polyph test --suggest\` drafts examples for transitions that none cover.
- Refresh this section and \`${DIGEST_FILE}\` with \`polyph digest --write\`.
${SECTION_END}`;

/** Adds the Polyph section to AGENTS.md, or updates it, and keeps the rest. */
export function mergeAgentsFile(existing: string | undefined): string {
  if (existing === undefined || existing.trim() === "") {
    return `# Agent instructions\n\n${AGENTS_SECTION}\n`;
  }
  const start = existing.indexOf(SECTION_START);
  const end = existing.indexOf(SECTION_END, start);
  if (start === -1 || end === -1) {
    return `${existing.trimEnd()}\n\n${AGENTS_SECTION}\n`;
  }
  return (
    existing.slice(0, start) +
    AGENTS_SECTION +
    existing.slice(end + SECTION_END.length)
  );
}
