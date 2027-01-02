import { App as AntApp } from "antd";
import { useEffect, useRef, type ReactNode } from "react";

type Tone = "success" | "info" | "warning" | "error";

type Toast = { tone: Tone; text: string };

const queue: Toast[] = [];
const listeners = new Set<(toast: Toast) => void>();

function emit(toast: Toast) {
  if (listeners.size === 0) {
    queue.push(toast);
    return;
  }
  for (const listener of listeners) {
    listener(toast);
  }
}

export function toastOk(text: string) {
  emit({ tone: "success", text });
}

export function toastInfo(text: string) {
  emit({ tone: "info", text });
}

export function toastWarn(text: string) {
  emit({ tone: "warning", text });
}

export function toastFail(text: string) {
  emit({ tone: "error", text });
}

export function ToastHost() {
  const { message } = AntApp.useApp();
  const messageRef = useRef(message);
  messageRef.current = message;
  useEffect(() => {
    const listener = (toast: Toast) => {
      void messageRef.current.open({
        type: toast.tone,
        content: toast.text,
        duration: toast.tone === "error" || toast.tone === "warning" ? 6 : 3,
      });
    };
    listeners.add(listener);
    for (const toast of queue.splice(0)) {
      listener(toast);
    }
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return null;
}

export function Flash(props: { text: string | null; tone?: Tone }) {
  const last = useRef<string | null>(null);
  const tone = props.tone ?? "success";
  useEffect(() => {
    if (!props.text) {
      last.current = null;
      return;
    }
    if (last.current === props.text) {
      return;
    }
    last.current = props.text;
    emit({ tone, text: props.text });
  }, [props.text, tone]);
  return null as ReactNode;
}
