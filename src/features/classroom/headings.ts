/** Untitled sections are stored as "Bagian 3"; that name is a placeholder, not a heading. */
export const sectionTitle = (title: string) => (/^Bagian \d+$/.test(title.trim()) ? '' : title);

/** Older readings repeat the section's name as the first Markdown heading; the page already shows it. */
export function withoutHeading(text: string, ...shown: string[]) {
  const [, heading, rest] = /^\s*#{1,3}\s+(.+?)\s*(?:\n+([\s\S]*))?$/.exec(text) ?? [];
  return heading && shown.some((s) => s.trim().toLowerCase() === heading.toLowerCase()) ? (rest ?? '') : text;
}
