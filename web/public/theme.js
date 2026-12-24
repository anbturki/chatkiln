// Runs before the page is drawn, so it never flashes in the wrong colours.
const kept = localStorage.getItem("theme");
const isSystemDark = matchMedia("(prefers-color-scheme: dark)").matches;
const isDark = kept === "dark" || (kept !== "light" && isSystemDark);
document.documentElement.classList.toggle("dark", isDark);
