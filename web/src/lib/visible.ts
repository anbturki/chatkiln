const UNSEEN =
  /[^\P{C}\n\t]|[^\P{Z} ]|[\p{Default_Ignorable_Code_Point}\u2800]/gu;

/** Shows characters that would hide text, or put it in another order, as their codes. */
export const visible = (text: string) =>
  text.replaceAll("\r\n", "\n").replace(UNSEEN, (character) => {
    const code = character.codePointAt(0) ?? 0;
    const shown = `[U+${code.toString(16).toUpperCase().padStart(4, "0")}]`;
    // Postgres ends a line here, and with it a comment.
    return character === "\r" ? `${shown}\n` : shown;
  });
