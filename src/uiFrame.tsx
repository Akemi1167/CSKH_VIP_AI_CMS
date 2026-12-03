import { App as AntApp, ConfigProvider } from "antd";
import viVN from "antd/locale/vi_VN";
import type { ReactNode } from "react";
import { cmsTheme, lightTheme, useDeskTheme } from "./theme.ts";
import { ToastHost } from "./toast.tsx";

export function UiFrame(props: { children: ReactNode }) {
  const mode = useDeskTheme();
  return (
    <ConfigProvider locale={viVN} theme={mode === "light" ? lightTheme : cmsTheme}>
      <AntApp>
        <ToastHost />
        {props.children}
      </AntApp>
    </ConfigProvider>
  );
}
