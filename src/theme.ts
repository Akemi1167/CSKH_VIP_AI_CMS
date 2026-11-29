import { useEffect, useState } from "react";
import { theme, type ThemeConfig } from "antd";

export type DeskTheme = "dark" | "light";

const STORAGE = "cskh.cms-theme";
const listeners = new Set<() => void>();

let current: DeskTheme = readStored();

export function deskTheme(): DeskTheme {
  return current;
}

export function setDeskTheme(next: DeskTheme): void {
  if (next === current) {
    return;
  }
  current = next;
  localStorage.setItem(STORAGE, next);
  applyTheme(next);
  for (const listener of listeners) {
    listener();
  }
}

export function useDeskTheme(): DeskTheme {
  const [mode, setMode] = useState(current);
  useEffect(() => {
    const listener = () => setMode(current);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return mode;
}

function readStored(): DeskTheme {
  try {
    return localStorage.getItem(STORAGE) === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

function applyTheme(next: DeskTheme): void {
  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = next;
  }
}

applyTheme(current);

const fontFamily = 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

export const cmsTheme: ThemeConfig = {
  algorithm: theme.darkAlgorithm,
  token: {
    colorPrimary: "#16a34a",
    colorInfo: "#16a34a",
    colorSuccess: "#34d399",
    colorWarning: "#fbbf24",
    colorError: "#ef4444",
    colorBgBase: "#0e1016",
    colorBgContainer: "#161922",
    colorBgElevated: "#1c2030",
    colorBorder: "#2a3040",
    colorText: "#eef0f6",
    colorTextSecondary: "#b8bfd0",
    borderRadius: 8,
    fontFamily,
  },
  components: {
    Table: {
      headerBg: "#12151c",
      rowHoverBg: "#1c2030",
      borderColor: "#2a3040",
    },
    Card: {
      colorBgContainer: "#161922",
    },
    Input: {
      colorBgContainer: "#1a1e28",
    },
    Select: {
      colorBgContainer: "#1a1e28",
    },
    Modal: {
      contentBg: "#161922",
      headerBg: "#161922",
    },
  },
};

export const lightTheme: ThemeConfig = {
  algorithm: theme.defaultAlgorithm,
  token: {
    colorPrimary: "#15803d",
    colorInfo: "#15803d",
    colorSuccess: "#166534",
    colorWarning: "#b45309",
    colorError: "#dc2626",
    colorBgBase: "#e6ebf2",
    colorBgContainer: "#ffffff",
    colorBgElevated: "#ffffff",
    colorBorder: "#c3ccd6",
    colorBorderSecondary: "#d0d7e2",
    colorSplit: "#d0d7e2",
    colorText: "#111827",
    colorTextSecondary: "#374151",
    colorTextTertiary: "#4b5563",
    colorTextQuaternary: "#6b7280",
    borderRadius: 8,
    fontFamily,
  },
  components: {
    Table: {
      headerBg: "#e8eef5",
      headerColor: "#111827",
      rowHoverBg: "#eef6f1",
      borderColor: "#c3ccd6",
    },
    Card: {
      colorBgContainer: "#ffffff",
    },
    Input: {
      colorBgContainer: "#ffffff",
    },
    Select: {
      colorBgContainer: "#ffffff",
    },
    Modal: {
      contentBg: "#ffffff",
      headerBg: "#ffffff",
    },
  },
};
