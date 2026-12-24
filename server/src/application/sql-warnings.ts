/** Code that a script makes or runs does what the statement that calls it does not show. Needing no context, this warns too often rather than too seldom. */
const CODE_WORDS =
  /\b(?:function|procedure|routine|trigger|rule|aggregate|operator|call|execute|do(?!\s+(?:nothing|update)\b))\b/i;
/** Not in every script, and easy to read past: rows removed or given other values, and rules on who sees them. */
const ROW_WORDS = /\b(?:update|delete|truncate|using|merge|security|policy)\b/i;
/** Control, format and unusual space characters, which can hide text or show it in another order. */
const UNSEEN =
  /[^\P{C}\n\r\t]|\r(?!\n)|[^\P{Z} ]|[\p{Default_Ignorable_Code_Point}\u2800]/u;

/** What to say about a script beside what a trial run on an empty copy can show. */
export function sqlWarnings(sql: string): string[] {
  const warnings: string[] = [];
  if (CODE_WORDS.test(sql)) {
    warnings.push(
      "This makes or runs code in the database. Read the code: it can change or delete rows, and a trial run does not show that.",
    );
  }
  if (ROW_WORDS.test(sql)) {
    warnings.push(
      "This can change or remove rows that are there, or change who may see them. A trial run does not show that.",
    );
  }
  if (UNSEEN.test(sql)) {
    warnings.push(
      "This has characters that cannot be seen. They are shown as codes, such as [U+202E].",
    );
  }
  return warnings;
}
