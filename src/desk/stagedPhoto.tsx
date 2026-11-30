import { useCallback, useEffect, useRef, useState } from "react";

const IMAGE_TYPE = /^image\/(png|jpe?g|webp|gif)$/i;
const IMAGE_LIMIT = 5 * 1024 * 1024;

export function useStagedPhoto() {
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const urlRef = useRef("");

  const clear = useCallback(() => {
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
    }
    urlRef.current = "";
    setUrl("");
    setFile(null);
  }, []);

  const stage = useCallback((next: File): boolean => {
    if (next.size === 0 || next.size > IMAGE_LIMIT || !IMAGE_TYPE.test(next.type)) {
      return false;
    }
    const nextUrl = URL.createObjectURL(next);
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
    }
    urlRef.current = nextUrl;
    setUrl(nextUrl);
    setFile(next);
    return true;
  }, []);

  useEffect(() => {
    return () => {
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current);
      }
    };
  }, []);

  return { file, url, stage, clear };
}

export function StagedPhoto(props: { url: string; removeLabel: string; onRemove: () => void }) {
  if (!props.url) {
    return null;
  }
  return (
    <div className="chat-staged">
      <img alt="" src={props.url} />
      <button type="button" onClick={props.onRemove}>
        {props.removeLabel}
      </button>
    </div>
  );
}
