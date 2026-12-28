import { useState } from "react";
import { BookOutlined, DeleteOutlined, SaveOutlined } from "@ant-design/icons";
import { Button, Input, Modal, Popconfirm, Select, Space, Switch } from "antd";
import { AliasKeywordInput, type AliasInputMode } from "./AliasKeywordInput.tsx";
import { RichDocEditor } from "./RichDocEditor.tsx";
import { useTr } from "./language.tsx";

export interface KnowledgeItemModalProps {
  open: boolean;
  editingId: string | null;
  canWrite: boolean;
  saving: boolean;
  categories: string[];
  category: string;
  question: string;
  alias: string[];
  content: string;
  enabled: boolean;
  onChangeCategory: (val: string) => void;
  onChangeQuestion: (val: string) => void;
  onChangeAlias: (val: string[]) => void;
  onChangeContent: (val: string) => void;
  onChangeEnabled: (val: boolean) => void;
  onClose: () => void;
  onSave: () => void | Promise<void>;
  onDelete?: (id: string) => void | Promise<void>;
}

/**
 * Spacious 2-column Knowledge Item Modal inspired by live-chat-chatbotAI-cms:
 * - Left pane: Question, Category, Alias (Chips / Text switcher)
 * - Right pane: Visual Rich Document Editor (edits Markdown as readable formatted text)
 */
export function KnowledgeItemModal({
  open,
  editingId,
  canWrite,
  saving,
  categories,
  category,
  question,
  alias,
  content,
  enabled,
  onChangeCategory,
  onChangeQuestion,
  onChangeAlias,
  onChangeContent,
  onChangeEnabled,
  onClose,
  onSave,
  onDelete,
}: KnowledgeItemModalProps) {
  const tr = useTr();
  const [aliasMode, setAliasMode] = useState<AliasInputMode>("chips");

  const wordCount = content
    .replace(/[*_`#>[\]()-]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  return (
    <Modal
      className="qa-edit-modal"
      open={open}
      centered
      destroyOnHidden
      onCancel={onClose}
      width="min(1120px, calc(100vw - 32px))"
      title={
        <div className="qa-hero-header">
          <div className="qa-hero-header__icon">
            <BookOutlined />
          </div>
          <div className="qa-hero-header__text">
            <div className="qa-hero-header__title">
              {editingId
                ? tr("Chỉnh sửa kiến thức AI", "编辑 AI 知识条目")
                : tr("Thêm kiến thức AI mới", "新增 AI 知识条目")}
            </div>
            <div className="qa-hero-header__sub">
              {tr(
                "Thiết lập chủ đề, từ khóa đồng nghĩa và nội dung trả lời chuẩn (hiển thị dạng văn bản, tự lưu chuẩn .md)",
                "设置主题、同义关键词与标准回复内容（文档式编辑，自动保存为 .md）",
              )}
            </div>
          </div>
          <div className="qa-hero-header__extra">
            <Switch
              size="small"
              checked={enabled}
              disabled={!canWrite}
              onChange={onChangeEnabled}
            />
            <span className="qa-hero-header__status">
              {enabled ? tr("Đang bật", "已启用") : tr("Đang ẩn", "已停用")}
            </span>
          </div>
        </div>
      }
      footer={
        <div className="qa-modal-footer">
          <div className="qa-modal-footer__left">
            {editingId && canWrite && onDelete ? (
              <Popconfirm
                title={tr("Xóa mục kiến thức này?", "确认删除该条知识？")}
                okText={tr("Xóa", "删除")}
                cancelText={tr("Hủy", "取消")}
                onConfirm={() => void onDelete(editingId)}
              >
                <Button size="small" danger loading={saving} icon={<DeleteOutlined />}>
                  {tr("Xóa", "删除")}
                </Button>
              </Popconfirm>
            ) : null}
            <div className="qa-footer-meta">
              <span>{tr(`${alias.length} từ khóa nhận diện`, `${alias.length} 个识别关键词`)}</span>
              <span className="qa-footer-meta__dot" aria-hidden="true" />
              <span>{tr(`${wordCount} từ`, `${wordCount} 词`)}</span>
            </div>
          </div>

          <Space>
            <Button onClick={onClose} disabled={saving}>
              {tr("Đóng", "关闭")}
            </Button>
            {canWrite ? (
              <Button
                type="primary"
                icon={<SaveOutlined />}
                loading={saving}
                onClick={() => void onSave()}
              >
                {tr("Lưu mục kiến thức", "保存知识")}
              </Button>
            ) : null}
          </Space>
        </div>
      }
    >
      <div className="qa-modal-grid">
        <div className="qa-modal-left">
          <div className="qa-q-block">
            <div className="qa-field-head">
              <label htmlFor="ai-qa-question" className="qa-field-head__left">
                <span className="qa-field-badge">Q</span>
                <span className="qa-field-label">
                  {tr("Chủ đề / Câu hỏi chính", "主题 / 主问题")}
                  <span className="qa-field-required" aria-hidden="true">
                    *
                  </span>
                </span>
              </label>
            </div>
            <Input
              id="ai-qa-question"
              className="qa-q-input"
              disabled={!canWrite}
              value={question}
              placeholder={tr("VD: Khách hỏi có điểm chưa / xong chưa", "例如：客户询问积分是否已到账")}
              onChange={(e) => onChangeQuestion(e.target.value)}
            />
          </div>

          <div className="qa-cat-block">
            <div className="qa-field-head">
              <span className="qa-field-head__left">
                <span className="qa-field-label">{tr("Danh mục", "分类")}</span>
              </span>
            </div>
            <Select
              showSearch
              allowClear
              disabled={!canWrite}
              style={{ width: "100%" }}
              value={category || undefined}
              placeholder={tr("Chọn danh mục", "选择分类")}
              options={categories.map((c) => ({ value: c, label: c }))}
              onChange={(v) => onChangeCategory(v ?? "")}
            />
          </div>

          <div className="qa-alias-block">
            <div className="qa-field-head">
              <label htmlFor="ai-qa-alias" className="qa-field-head__left">
                <span className="qa-field-badge">Alias</span>
                <span className="qa-field-label">{tr("Từ khóa đồng nghĩa", "同义关键词")}</span>
                {alias.length > 0 ? <span className="qa-field-count">{alias.length}</span> : null}
              </label>

              <div className="qa-mode-switch" role="group" aria-label={tr("Chế độ nhập từ khóa", "关键词模式")}>
                <button
                  type="button"
                  className={`qa-mode-switch__btn${aliasMode === "chips" ? " is-active" : ""}`}
                  onClick={() => setAliasMode("chips")}
                >
                  {tr("Thẻ", "标签")}
                </button>
                <button
                  type="button"
                  className={`qa-mode-switch__btn${aliasMode === "text" ? " is-active" : ""}`}
                  onClick={() => setAliasMode("text")}
                >
                  {tr("Văn bản", "文本")}
                </button>
              </div>
            </div>

            <AliasKeywordInput
              id="ai-qa-alias"
              value={alias}
              onChange={onChangeAlias}
              mode={aliasMode}
              disabled={!canWrite}
            />
          </div>
        </div>

        <div className="qa-modal-right">
          <div className="qa-field-head">
            <div className="qa-field-head__left">
              <span className="qa-field-badge">Content</span>
              <span className="qa-field-label">
                {tr("Nội dung trả lời chính thức", "标准回复内容")}
                <span className="qa-field-required" aria-hidden="true">
                  *
                </span>
              </span>
            </div>
          </div>

          <RichDocEditor
            key={editingId ?? "__new__"}
            value={content}
            onChange={onChangeContent}
            disabled={!canWrite}
            fillHeight
            minHeight={260}
            placeholder={tr(
              "Nhập nội dung trả lời như văn bản thông thường (có thể in đậm, gạch đầu dòng, đánh số, chèn link)...",
              "像普通文档一样输入回复内容（支持加粗、列表、链接）...",
            )}
          />
        </div>
      </div>
    </Modal>
  );
}
