import { useRef, useState } from "react";
import { CloseOutlined, PlusOutlined } from "@ant-design/icons";
import { Input } from "antd";
import { appendAliasText, dedupeAliases, splitAliasDraft } from "./aiMarkdown.ts";
import { useTr } from "./language.tsx";

export type AliasInputMode = "chips" | "text";

export interface AliasKeywordInputProps {
  id?: string;
  value: string[];
  onChange: (next: string[]) => void;
  mode: AliasInputMode;
  disabled?: boolean;
}

/**
 * Alias keyword input modeled after live-chat-chatbotAI-cms:
 * supports scannable Chips mode (EVKey/IME-safe + bulk paste) and full-height Text mode.
 */
export function AliasKeywordInput({
  id,
  value,
  onChange,
  mode,
  disabled = false,
}: AliasKeywordInputProps) {
  const tr = useTr();
  const [draft, setDraft] = useState("");
  const lastCompEndRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const commitText = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setDraft("");
      return;
    }
    onChange(appendAliasText(value, trimmed));
    setDraft("");
  };

  if (mode === "text") {
    return (
      <Input.TextArea
        id={id}
        disabled={disabled}
        className="qa-alias-textarea"
        value={value.join("\n")}
        onChange={(e) => {
          const lines = e.target.value.split(/\r?\n/);
          onChange(dedupeAliases(lines));
        }}
        placeholder={tr(
          "Mỗi dòng 1 câu hỏi tương tự hoặc từ khóa đồng nghĩa...\nVD:\nAnh nhận được SMS\nAnh muốn nhận khuyến mãi\nNhận ở đây đúng không em?",
          "每行输入一个同义问法或关键词...",
        )}
      />
    );
  }

  return (
    <div className={`qa-alias-box${disabled ? " is-disabled" : ""}`}>
      <div className="qa-alias-composer">
        <input
          ref={inputRef}
          id={id}
          type="text"
          disabled={disabled}
          className="qa-alias-input"
          value={draft}
          placeholder={tr(
            "Nhập từ khóa rồi nhấn Enter hoặc dấu phẩy...",
            "输入关键词后按 Enter 或逗号...",
          )}
          onCompositionEnd={(e) => {
            lastCompEndRef.current = e.timeStamp;
          }}
          onChange={(e) => {
            const raw = e.target.value;
            if (e.nativeEvent instanceof InputEvent && e.nativeEvent.isComposing) {
              setDraft(raw);
              return;
            }
            const { committed, remainder } = splitAliasDraft(raw);
            if (committed.length > 0) {
              onChange(dedupeAliases([...value, ...committed]));
              setDraft(remainder.trimStart());
            } else {
              setDraft(raw);
            }
          }}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData("text");
            if (!pasted) return;
            if (/[,|，\r\n]/.test(pasted)) {
              e.preventDefault();
              commitText(draft.trim() ? `${draft}\n${pasted}` : pasted);
            }
          }}
          onKeyDown={(e) => {
            const native = e.nativeEvent as KeyboardEvent;
            if (native.isComposing || native.keyCode === 229) return;
            if (lastCompEndRef.current !== null && e.timeStamp - lastCompEndRef.current < 80) return;
            if (e.key === "Enter") {
              e.preventDefault();
              commitText(draft);
            } else if (e.key === "Backspace" && !draft && value.length > 0) {
              e.preventDefault();
              onChange(value.slice(0, -1));
            }
          }}
          onBlur={() => {
            if (draft.trim()) commitText(draft);
          }}
        />
        <button
          type="button"
          className="qa-alias-add-btn"
          disabled={disabled || !draft.trim()}
          aria-label={tr("Thêm từ khóa", "添加关键词")}
          title={tr("Thêm từ khóa", "添加关键词")}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            commitText(draft);
            inputRef.current?.focus();
          }}
        >
          <PlusOutlined />
        </button>
      </div>

      <div className="qa-alias-chips-scroll">
        {value.length === 0 ? (
          <div className="qa-alias-empty">
            {tr(
              "Chưa có từ khóa nào. Nhập câu hỏi tương tự hoặc dán danh sách ngăn cách bằng dấu phẩy (,), (|) hoặc xuống dòng.",
              "暂无关键词。输入同类问法或粘贴以逗号 (,) / (|) / 换行分隔的列表。",
            )}
          </div>
        ) : (
          <div className="qa-alias-chips-list">
            {value.map((kw, idx) => (
              <span key={`${kw.toLowerCase()}-${idx}`} className="qa-alias-chip">
                <span className="qa-alias-chip__text">{kw}</span>
                {!disabled ? (
                  <button
                    type="button"
                    className="qa-alias-chip__remove"
                    aria-label={tr(`Xóa từ khóa ${kw}`, `删除关键词 ${kw}`)}
                    onClick={() => onChange(value.filter((_, i) => i !== idx))}
                  >
                    <CloseOutlined style={{ fontSize: 10 }} />
                  </button>
                ) : null}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="qa-alias-footer">
        <span className="qa-alias-hint">
          {tr("Enter hoặc dấu phẩy để thêm · Hỗ trợ dán hàng loạt", "按 Enter 或逗号添加 · 支持批量粘贴")}
        </span>
        {!disabled && value.length >= 2 ? (
          <button type="button" className="qa-alias-clear-btn" onClick={() => onChange([])}>
            {tr("Xóa hết", "清空")}
          </button>
        ) : null}
      </div>
    </div>
  );
}
