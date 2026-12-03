import { useEffect, type ReactNode } from "react";
import type { ApiError } from "./api.ts";
import { toastFail } from "./toast.tsx";

export function ErrorAlert(props: { error: ApiError | null; action?: ReactNode }) {
  const error = props.error;

  useEffect(() => {
    if (!error) {
      return;
    }
    const code = error.requestId ? ` · ${shortRequestId(error.requestId)}` : "";
    toastFail(`${error.message}${code}`);
  }, [error]);

  if (!error || !props.action) {
    return null;
  }
  return <div className="notice__action">{props.action}</div>;
}

function shortRequestId(id: string): string {
  const compact = id.replaceAll("-", "");
  return compact.length > 8 ? compact.slice(0, 8) : id;
}
