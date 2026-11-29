import { useDeskLang } from "./language.tsx";
import { setDeskTheme, useDeskTheme } from "../theme.ts";

export function ThemeSwitch() {
  const mode = useDeskTheme();
  const lang = useDeskLang();
  const dark = lang === "zh" ? "暗色" : "Tối";
  const light = lang === "zh" ? "亮色" : "Sáng";
  return (
    <div className="cms-lang">
      <button type="button" className={mode === "dark" ? "is-on" : undefined} onClick={() => setDeskTheme("dark")}>
        {dark}
      </button>
      <button type="button" className={mode === "light" ? "is-on" : undefined} onClick={() => setDeskTheme("light")}>
        {light}
      </button>
    </div>
  );
}
