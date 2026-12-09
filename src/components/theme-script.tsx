/**
 * Runs before the first paint (it's an inline script in <head>, not a bundle),
 * so a saved theme is applied without a flash of the wrong colours.
 * Wrapped in try/catch because localStorage can throw (e.g. blocked storage).
 */
export const THEME_STORAGE_KEY = "agent-audit-theme";

const script = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t==="light"||t==="dark"){document.documentElement.setAttribute("data-theme",t);}}catch(e){}})();`;

export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}
