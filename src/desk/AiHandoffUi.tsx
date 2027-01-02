import { BellOutlined, RobotOutlined, UserOutlined } from "@ant-design/icons";
import { Button, Tooltip } from "antd";
import { useTr } from "./language.tsx";

export type TaskAiState = {
  task_id: string;
  dify_enabled: boolean;
  auto_reply_enabled: boolean;
  copilot_enabled: boolean;
  ai_enabled: boolean;
  auto_reply_count: number;
  max_auto_replies: number;
  handoff_reason: string | null;
};

export function isAiHandoffReason(reason: string | null | undefined): boolean {
  return reason === "customer_requested_human" || reason === "max_replies" || reason === "ai_escalated";
}

export function isOpenTaskStatus(status: string | null | undefined): boolean {
  return status === "QUEUED" || status === "ASSIGNED" || status === "IN_PROGRESS" || status === "WAITING_CUSTOMER";
}

export function aiReasonText(reason: string | null | undefined, tr: (vi: string, zh: string) => string): string {
  switch (reason) {
    case "customer_requested_human":
      return tr("Khách yêu cầu gặp CSKH", "客户要求人工客服");
    case "ai_escalated":
      return tr("ABCVIP AI đã chủ động chuyển về CSKH xử lý", "ABCVIP AI 已主动转交人工处理");
    case "max_replies":
      return tr("ABCVIP AI đã đạt giới hạn lượt tự trả lời", "ABCVIP AI 已达自动回复上限");
    case "staff_replied":
      return tr("CSKH đã trả lời và tiếp quản", "客服已回复并接管");
    case "manual_off":
      return tr("CSKH đã chủ động tắt AI tiếp quản", "客服已主动关闭 AI 接管");
    default:
      return tr("ABCVIP AI đang tắt", "ABCVIP AI 已关闭");
  }
}

export function AiListBadge(props: {
  status?: string | null;
  aiEnabled?: boolean;
  handoffReason?: string | null;
  showAiActive?: boolean;
}) {
  const tr = useTr();
  if (props.status && !isOpenTaskStatus(props.status)) {
    return null;
  }
  if (props.aiEnabled === false && isAiHandoffReason(props.handoffReason)) {
    return (
      <span className="ai-list-badge ai-list-badge--handoff">
        <BellOutlined />
        <span>{tr("AI chuyển CSKH", "AI 转人工")}</span>
      </span>
    );
  }
  if (props.aiEnabled === false && (props.handoffReason === "staff_replied" || props.handoffReason === "manual_off")) {
    return (
      <span className="ai-list-badge ai-list-badge--staff">
        <UserOutlined />
        <span>{tr("CSKH tiếp quản", "人工接管")}</span>
      </span>
    );
  }
  if (props.showAiActive && props.aiEnabled !== false) {
    return (
      <span className="ai-list-badge ai-list-badge--ai">
        <RobotOutlined />
        <span>{tr("AI đang trực", "AI 自动")}</span>
      </span>
    );
  }
  return null;
}

export function AiHandoffBanner(props: {
  status?: string | null;
  aiEnabled?: boolean;
  handoffReason?: string | null;
  autoReplyActive?: boolean;
  canTakeover?: boolean;
  compact?: boolean;
}) {
  const tr = useTr();
  if (props.status && !isOpenTaskStatus(props.status)) {
    return null;
  }
  if (props.aiEnabled === false && isAiHandoffReason(props.handoffReason)) {
    return (
      <div className={props.compact ? "ai-handoff-banner ai-handoff-banner--handoff ai-handoff-banner--compact" : "ai-handoff-banner ai-handoff-banner--handoff"} role="status">
        <BellOutlined />
        <span>
          <strong>{tr("ABCVIP AI đã chuyển về CSKH", "ABCVIP AI 已转交人工")}</strong>
          {" · "}
          {aiReasonText(props.handoffReason, tr)}
          {props.compact ? "" : tr(" — AI đã tự dừng, mời CSKH tiếp tục hỗ trợ.", " — AI 已自动停止，请客服继续处理。")}
        </span>
      </div>
    );
  }
  if (props.aiEnabled !== false && props.autoReplyActive && props.canTakeover && !props.compact) {
    return (
      <div className="ai-handoff-banner ai-handoff-banner--ai" role="status">
        <RobotOutlined />
        <span>
          {tr(
            "ABCVIP AI đang hỗ trợ hội thoại này. Bấm \"Tiếp quản (Tắt AI)\" hoặc gửi tin nhắn, AI sẽ tự dừng ngay để tránh chat song song.",
            "ABCVIP AI 正在接待此会话。点击「接管（关闭 AI）」或直接发送消息，AI 将立即停止，不会同时回复。",
          )}
        </span>
      </div>
    );
  }
  return null;
}

export function AiTakeoverControl(props: {
  aiState: TaskAiState | null;
  handoffReason?: string | null;
  canHandle: boolean;
  busy: boolean;
  compact?: boolean;
  onToggle: (next: boolean) => void;
}) {
  const tr = useTr();
  if (!props.aiState?.dify_enabled || !props.aiState.auto_reply_enabled) {
    return null;
  }
  const isOn = props.aiState.ai_enabled;
  const reason = props.aiState.handoff_reason ?? props.handoffReason;
  if (isOn) {
    return (
      <Tooltip
        title={tr(
          `ABCVIP AI đang tự trả lời (${props.aiState.auto_reply_count} lượt). Bấm để CSKH chủ động tiếp quản ngay mà không cần gửi tin.`,
          `ABCVIP AI 自动回复中（已回复 ${props.aiState.auto_reply_count} 次）。点击由客服主动接管，无需先发消息。`,
        )}
      >
        <Button
          size="small"
          className="ai-takeover-btn ai-takeover-btn--active"
          icon={<UserOutlined />}
          loading={props.busy}
          disabled={!props.canHandle}
          onClick={() => props.onToggle(false)}
        >
          {props.compact ? tr("Tiếp quản (Tắt AI)", "接管(关AI)") : tr("Tiếp quản (Tắt AI)", "接管（关闭 AI）")}
        </Button>
      </Tooltip>
    );
  }
  const fromHandoff = isAiHandoffReason(reason);
  return (
    <Tooltip
      title={`${aiReasonText(reason, tr)}. ${tr("Bấm để giao lại cho ABCVIP AI tự trả lời.", "点击重新交由 ABCVIP AI 自动回复。")}`}
    >
      <Button
        size="small"
        className={fromHandoff ? "ai-takeover-btn ai-takeover-btn--handoff" : "ai-takeover-btn ai-takeover-btn--off"}
        icon={<RobotOutlined />}
        loading={props.busy}
        disabled={!props.canHandle}
        onClick={() => props.onToggle(true)}
      >
        {props.compact ? tr("Bật lại AI", "重启 AI") : tr("Bật lại AI", "重新开启 AI")}
      </Button>
    </Tooltip>
  );
}
