const FOLLOW_THE_VISITOR = `
const dark = matchMedia("(prefers-color-scheme: dark)");
const apply = () => document.documentElement.classList.toggle("dark", dark.matches);
dark.addEventListener("change", apply);
apply();
`;

/** Follows the visitor's light or dark setting, from before the page is first drawn. */
export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: FOLLOW_THE_VISITOR }} />;
}
