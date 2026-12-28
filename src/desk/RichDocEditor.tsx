import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BoldOutlined,
  CodeOutlined,
  FileMarkdownOutlined,
  FileTextOutlined,
  ItalicOutlined,
  LinkOutlined,
  OrderedListOutlined,
  RedoOutlined,
  StrikethroughOutlined,
  UnderlineOutlined,
  UndoOutlined,
  UnorderedListOutlined,
} from "@ant-design/icons";
import Placeholder from "@tiptap/extension-placeholder";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Button, Input, Popover, Select, Space } from "antd";
import { markdownToRichHtml, richHtmlToMarkdown } from "./aiMarkdown.ts";
import { useTr } from "./language.tsx";

export interface RichDocEditorProps {
  /** Stored Markdown string — edited visually like a normal document. */
  value: string;
  onChange?: (markdown: string) => void;
  placeholder?: string;
  disabled?: boolean;
  fillHeight?: boolean;
  minHeight?: number;
  maxHeight?: number;
  allowMarkdownToggle?: boolean;
}

export function RichDocEditor({
  value,
  onChange,
  placeholder,
  disabled = false,
  fillHeight = false,
  minHeight = 200,
  maxHeight,
  allowMarkdownToggle = true,
}: RichDocEditorProps) {
  const tr = useTr();
  const onChangeRef = useRef(onChange);
  const lastEmittedMdRef = useRef<string>(value);
  const [rawMode, setRawMode] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkText, setLinkText] = useState("");

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const effectivePlaceholder = placeholder || tr("Nhập nội dung văn bản...", "输入文本内容...");
  const [initialHtml] = useState(() => markdownToRichHtml(value));

  const extensions = useMemo(
    () => [
      StarterKit.configure({
        link: {
          openOnClick: false,
          autolink: true,
          HTMLAttributes: { target: "_blank", rel: "noopener noreferrer" },
        },
        heading: { levels: [1, 2, 3, 4] },
      }),
      Placeholder.configure({ placeholder: effectivePlaceholder }),
    ],
    [effectivePlaceholder],
  );

  const editor = useEditor({
    extensions,
    content: initialHtml,
    editable: !disabled,
    editorProps: {
      attributes: {
        class: "rich-doc-prose ProseMirror",
      },
    },
    onUpdate: ({ editor: e }) => {
      const md = richHtmlToMarkdown(e.getHTML());
      lastEmittedMdRef.current = md;
      onChangeRef.current?.(md);
    },
  });

  // Sync external Markdown changes into TipTap without disturbing cursor while user types
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (value === lastEmittedMdRef.current) return;
    lastEmittedMdRef.current = value;
    editor.commands.setContent(markdownToRichHtml(value), { emitUpdate: false });
  }, [editor, value]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (editor.isEditable !== !disabled) {
      editor.setEditable(!disabled, false);
    }
  }, [disabled, editor]);

  const toolbarState = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      if (!e) return null;
      const heading = e.isActive("heading", { level: 1 })
        ? "h1"
        : e.isActive("heading", { level: 2 })
          ? "h2"
          : e.isActive("heading", { level: 3 })
            ? "h3"
            : "p";
      return {
        heading,
        bold: e.isActive("bold"),
        italic: e.isActive("italic"),
        underline: e.isActive("underline"),
        strike: e.isActive("strike"),
        bulletList: e.isActive("bulletList"),
        orderedList: e.isActive("orderedList"),
        blockquote: e.isActive("blockquote"),
        code: e.isActive("code"),
        link: e.isActive("link"),
        canUndo: e.can().undo(),
        canRedo: e.can().redo(),
      };
    },
  });

  const handleToggleMode = useCallback(
    (nextRaw: boolean) => {
      if (nextRaw === rawMode) return;
      if (!nextRaw && editor && !editor.isDestroyed) {
        lastEmittedMdRef.current = value;
        editor.commands.setContent(markdownToRichHtml(value), { emitUpdate: false });
      }
      setRawMode(nextRaw);
    },
    [editor, rawMode, value],
  );

  const handleOpenLink = useCallback(() => {
    if (!editor) return;
    const { from, to, empty } = editor.state.selection;
    const selected = empty ? "" : editor.state.doc.textBetween(from, to, " ");
    const existingHref = (editor.getAttributes("link").href as string | undefined) || "";
    setLinkUrl(existingHref);
    setLinkText(selected);
    setLinkOpen(true);
  }, [editor]);

  const handleInsertLink = useCallback(() => {
    if (!editor) return;
    const url = linkUrl.trim();
    if (!url) {
      editor.chain().focus().unsetLink().run();
      setLinkOpen(false);
      return;
    }
    const safeUrl = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    const { from, to, empty } = editor.state.selection;
    const display = linkText.trim() || safeUrl;
    if (empty) {
      editor
        .chain()
        .focus()
        .insertContent({
          type: "text",
          text: display,
          marks: [{ type: "link", attrs: { href: safeUrl, target: "_blank", rel: "noopener noreferrer" } }],
        })
        .run();
    } else if (linkText.trim() && linkText.trim() !== editor.state.doc.textBetween(from, to, " ")) {
      editor
        .chain()
        .focus()
        .deleteSelection()
        .insertContent({
          type: "text",
          text: display,
          marks: [{ type: "link", attrs: { href: safeUrl, target: "_blank", rel: "noopener noreferrer" } }],
        })
        .run();
    } else {
      editor.chain().focus().extendMarkRange("link").setLink({ href: safeUrl }).run();
    }
    setLinkOpen(false);
  }, [editor, linkText, linkUrl]);

  const locked = disabled || rawMode;

  const headingOptions = useMemo(
    () => [
      { value: "p", label: tr("Văn bản", "正文") },
      { value: "h2", label: tr("Tiêu đề lớn", "大标题") },
      { value: "h3", label: tr("Tiêu đề nhỏ", "小标题") },
    ],
    [tr],
  );

  return (
    <div
      className={`rich-doc-editor${fillHeight ? " rich-doc-editor--fill" : ""}${disabled ? " is-disabled" : ""}`}
    >
      <div className="rich-doc-toolbar">
        <div className="rich-doc-toolbar__group">
          <button
            type="button"
            className="rich-doc-btn"
            title={tr("Hoàn tác", "撤销")}
            disabled={locked || !toolbarState?.canUndo}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().undo().run()}
          >
            <UndoOutlined />
          </button>
          <button
            type="button"
            className="rich-doc-btn"
            title={tr("Làm lại", "重做")}
            disabled={locked || !toolbarState?.canRedo}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().redo().run()}
          >
            <RedoOutlined />
          </button>

          <span className="rich-doc-sep" />

          <Select
            size="small"
            style={{ width: 108 }}
            disabled={locked}
            value={toolbarState?.heading === "h1" ? "h2" : toolbarState?.heading || "p"}
            options={headingOptions}
            onChange={(val) => {
              if (!editor || locked) return;
              if (val === "p") editor.chain().focus().setParagraph().run();
              else if (val === "h2") editor.chain().focus().toggleHeading({ level: 2 }).run();
              else if (val === "h3") editor.chain().focus().toggleHeading({ level: 3 }).run();
            }}
          />

          <span className="rich-doc-sep" />

          <button
            type="button"
            className={`rich-doc-btn${toolbarState?.bold ? " is-active" : ""}`}
            title={tr("In đậm (Ctrl+B)", "粗体")}
            disabled={locked}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().toggleBold().run()}
          >
            <BoldOutlined />
          </button>
          <button
            type="button"
            className={`rich-doc-btn${toolbarState?.italic ? " is-active" : ""}`}
            title={tr("In nghiêng (Ctrl+I)", "斜体")}
            disabled={locked}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().toggleItalic().run()}
          >
            <ItalicOutlined />
          </button>
          <button
            type="button"
            className={`rich-doc-btn${toolbarState?.underline ? " is-active" : ""}`}
            title={tr("Gạch chân (Ctrl+U)", "下划线")}
            disabled={locked}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().toggleUnderline().run()}
          >
            <UnderlineOutlined />
          </button>
          <button
            type="button"
            className={`rich-doc-btn${toolbarState?.strike ? " is-active" : ""}`}
            title={tr("Gạch ngang", "删除线")}
            disabled={locked}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().toggleStrike().run()}
          >
            <StrikethroughOutlined />
          </button>

          <span className="rich-doc-sep" />

          <button
            type="button"
            className={`rich-doc-btn${toolbarState?.bulletList ? " is-active" : ""}`}
            title={tr("Danh sách gạch đầu dòng", "无序列表")}
            disabled={locked}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
          >
            <UnorderedListOutlined />
          </button>
          <button
            type="button"
            className={`rich-doc-btn${toolbarState?.orderedList ? " is-active" : ""}`}
            title={tr("Danh sách đánh số", "有序列表")}
            disabled={locked}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().toggleOrderedList().run()}
          >
            <OrderedListOutlined />
          </button>
          <button
            type="button"
            className={`rich-doc-btn${toolbarState?.blockquote ? " is-active" : ""}`}
            title={tr("Trích dẫn", "引用")}
            disabled={locked}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().toggleBlockquote().run()}
          >
            “
          </button>
          <button
            type="button"
            className={`rich-doc-btn${toolbarState?.code ? " is-active" : ""}`}
            title={tr("Mã ngắn (Inline code)", "行内代码")}
            disabled={locked}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().toggleCode().run()}
          >
            <CodeOutlined />
          </button>

          <Popover
            trigger="click"
            open={linkOpen && !locked}
            onOpenChange={(next) => {
              if (next) handleOpenLink();
              else setLinkOpen(false);
            }}
            content={
              <div style={{ width: 270, display: "flex", flexDirection: "column", gap: 8 }}>
                <Input
                  size="small"
                  value={linkUrl}
                  placeholder="https://..."
                  onChange={(e) => setLinkUrl(e.target.value)}
                  onPressEnter={handleInsertLink}
                />
                <Input
                  size="small"
                  value={linkText}
                  placeholder={tr("Chữ hiển thị (tùy chọn)", "显示文字（可选）")}
                  onChange={(e) => setLinkText(e.target.value)}
                  onPressEnter={handleInsertLink}
                />
                <Space style={{ justifyContent: "flex-end" }}>
                  <Button size="small" onClick={() => setLinkOpen(false)}>
                    {tr("Hủy", "取消")}
                  </Button>
                  <Button size="small" type="primary" onClick={handleInsertLink}>
                    {tr("Chèn link", "插入链接")}
                  </Button>
                </Space>
              </div>
            }
          >
            <button
              type="button"
              className={`rich-doc-btn${toolbarState?.link ? " is-active" : ""}`}
              title={tr("Chèn đường dẫn", "插入链接")}
              disabled={locked}
              onMouseDown={(e) => e.preventDefault()}
            >
              <LinkOutlined />
            </button>
          </Popover>
        </div>

        {allowMarkdownToggle ? (
          <div className="qa-mode-switch" role="group" aria-label={tr("Chế độ hiển thị", "视图模式")}>
            <button
              type="button"
              className={`qa-mode-switch__btn${!rawMode ? " is-active" : ""}`}
              onClick={() => handleToggleMode(false)}
            >
              <FileTextOutlined /> {tr("Văn bản", "文档")}
            </button>
            <button
              type="button"
              className={`qa-mode-switch__btn${rawMode ? " is-active" : ""}`}
              onClick={() => handleToggleMode(true)}
            >
              <FileMarkdownOutlined /> .md
            </button>
          </div>
        ) : null}
      </div>

      <div
        className="rich-doc-body"
        style={
          fillHeight
            ? { minHeight }
            : {
                minHeight,
                maxHeight,
                overflowY: maxHeight ? "auto" : undefined,
              }
        }
      >
        {rawMode ? (
          <textarea
            className="rich-doc-source"
            value={value}
            disabled={disabled}
            placeholder={effectivePlaceholder}
            onChange={(e) => {
              const next = e.target.value;
              lastEmittedMdRef.current = next;
              onChange?.(next);
            }}
          />
        ) : (
          <EditorContent editor={editor} />
        )}
      </div>
    </div>
  );
}
