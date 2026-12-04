/**
 * A short fingerprint of everything that decides how an Awakener plays: cards, talents, enlightens and stats.
 *
 * Facts on this site update on their own. Our written opinions do not, so we store the fingerprint each kit had
 * when we last reviewed it (`src/data/knowledge/reviewed.json`) and compare. Pure code: it runs in Node scripts
 * and at build time.
 */

interface KitParts {
  realm?: unknown;
  type?: unknown;
  stats?: unknown;
  skills?: unknown;
  derivedSkills?: unknown;
  talents?: unknown;
  enlightens?: unknown;
  overlays?: unknown;
}

/** Stable JSON: object keys sorted, so a reordered upstream export does not look like a change. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/** 53-bit string hash (cyrb53). Not cryptographic: it only has to notice edits. */
function hash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36).padStart(11, '0');
}

export function kitFingerprint(detail: KitParts): string {
  const { realm, type, stats, skills, derivedSkills, talents, enlightens, overlays } = detail;
  return hash(stable({ realm, type, stats, skills, derivedSkills, talents, enlightens, overlays }));
}
