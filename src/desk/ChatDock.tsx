import { CloseOutlined, MinusOutlined, PictureOutlined, RobotOutlined } from "@ant-design/icons";
import { Button, Input, Popconfirm } from "antd";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { ApiError, api } from "../api.ts";
import { imageFromPaste } from "../clipboardImage.ts";
import { formatStamp } from "../copy.ts";
import { ChatBody } from "./ChatBody.tsx";
import { bindInboxBoard, markInboxRead, reportTaskRead, sendStaffReply, staffChatLive } from "./inboxWatch.ts";
import { applyDockAiState, applyDockLiveMessage, applyDockLiveTask, applyDockRead, applyDockRecall, closeDockChat, noteDockFocus, patchDockTask, prependDockMessages, replaceDockTask, seedDockBubble, setDockDraft, setDockExpanded, useChatDock, type DockMessage, type DockTask } from "./chatDock.ts";
import { StagedPhoto } from "./stagedPhoto.tsx";
import { showReadMark } from "../readMark.ts";
import { useTr } from "./language.tsx";
import { toastFail, toastOk } from "../toast.tsx";
import { AiHandoffBanner, AiTakeoverControl, isAiHandoffReason, isOpenTaskStatus, type TaskAiState } from "./AiHandoffUi.tsx";
import { PromotionButton } from "./PromotionButton.tsx";

const OPEN_STATUS = new Set(["ASSIGNED", "IN_PROGRESS", "WAITING_CUSTOMER"]);

const NEXT_STATUS: Record<string, string[]> = {
  ASSIGNED: ["IN_PROGRESS", "WAITING_CUSTOMER", "COMPLETED"],
  IN_PROGRESS: ["WAITING_CUSTOMER", "COMPLETED"],
  WAITING_CUSTOMER: ["IN_PROGRESS", "COMPLETED"],
};

function statusText(status: string, tr: (vi: string, zh: string) => string): string {
  switch (status) {
    case "ASSIGNED":
      return tr("Đã giao", "已分配");
    case "IN_PROGRESS":
      return tr("Đang xử lý", "处理中");
    case "WAITING_CUSTOMER":
      return tr("Chờ khách", "等待客户");
    case "COMPLETED":
      return tr("Xong", "完成");
    case "CANCELLED":
      return tr("Đã hủy", "已取消");
    default:
      return status;
  }
}

function guestName(task: DockTask, tr: (vi: string, zh: string) => string): string {
  const account = task.member?.game_account?.trim();
  if (account) {
    return account;
  }
  const display = task.member?.display_name?.trim();
  if (display) {
    return display;
  }
  return task.customer_ref.replace(/^tg:/i, "").trim() || tr("Khách", "客户");
}

function guestFacts(task: DockTask, tr: (vi: string, zh: string) => string): string {
  const channel = task.channel === "telegram" ? "Telegram" : "Web";
  const site = task.member?.site ? `${tr("Đài", "站点")} ${task.member.site}` : "";
  const status = statusText(task.status, tr);
  return [site, channel, status].filter(Boolean).join(" · ");
}

function guestPlace(task: DockTask): string {
  return [task.client_ip?.trim(), task.client_country?.trim()].filter((part) => Boolean(part)).join(" · ");
}

function guestWhere(task: DockTask, tr: (vi: string, zh: string) => string): string {
  return [guestFacts(task, tr), guestPlace(task)].filter(Boolean).join(" · ");
}

function initial(name: string): string {
  return (name.trim().slice(0, 1) || "?").toUpperCase();
}

export function ChatDock(props: {
  page: string;
  scope: "own" | "staff" | "team";
  canUpdate: boolean;
  canManageAny: boolean;
  canEditPromotion: boolean;
  selfId: string;
  onUnauthorized: () => void;
  onMfaSetup: () => void;
}) {
  const tr = useTr();
  const windows = useChatDock();
  const [promo, setPromo] = useState<Record<string, { points: number | null }>>({});
  const [aiStates, setAiStates] = useState<Record<string, TaskAiState>>({});
  const [aiBusyId, setAiBusyId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [suggestingId, setSuggestingId] = useState<string | null>(null);
  const [photos, setPhotos] = useState<Record<string, { file: File; url: string }>>({});
  const pageRef = useRef(props.page);
  const scopeRef = useRef(props.scope);
  const caretRef = useRef<{ el: HTMLTextAreaElement; start: number; end: number } | null>(null);
  const olderFlight = useRef(false);
  pageRef.current = props.page;
  scopeRef.current = props.scope;

  useLayoutEffect(() => {
    const caret = caretRef.current;
    caretRef.current = null;
    if (!caret?.el.isConnected || document.activeElement === caret.el) {
      return;
    }
    caret.el.focus({ preventScroll: true });
    caret.el.setSelectionRange(caret.start, caret.end);
  });

  useEffect(() => {
    return bindInboxBoard({
      onStatus: () => undefined,
      onMessage: (event) => {
        const active = document.activeElement;
        if (active instanceof HTMLTextAreaElement) {
          caretRef.current = { el: active, start: active.selectionStart ?? active.value.length, end: active.selectionEnd ?? active.value.length };
        }
        if (event.verify) {
          return;
        }
        if (typeof event.ai_enabled === "boolean" || event.ai_handoff_reason !== undefined) {
          setAiStates((current) => {
            const existing = current[event.task_id];
            if (!existing) {
              return current;
            }
            return {
              ...current,
              [event.task_id]: {
                ...existing,
                ...(typeof event.ai_enabled === "boolean" ? { ai_enabled: event.ai_enabled } : {}),
                ...(event.ai_handoff_reason !== undefined ? { handoff_reason: event.ai_handoff_reason } : {}),
              },
            };
          });
        }
        if (scopeRef.current !== "staff" && pageRef.current !== "inbox" && (event.sender_type === "customer" || (event.sender_type === "bot" && event.ai_handoff === true))) {
          seedDockBubble(event);
          return;
        }
        applyDockLiveMessage(event);
      },
      onRead: (event) => applyDockRead(event.task_id, event.message_ids, event.read_at),
      onRecall: (event) => applyDockRecall(event),
      onTask: (event) => {
        if (typeof event.ai_enabled === "boolean" || event.ai_handoff_reason !== undefined) {
          setAiStates((current) => {
            const existing = current[event.task_id];
            if (!existing) {
              return current;
            }
            return {
              ...current,
              [event.task_id]: {
                ...existing,
                ...(typeof event.ai_enabled === "boolean" ? { ai_enabled: event.ai_enabled } : {}),
                ...(event.ai_handoff_reason !== undefined ? { handoff_reason: event.ai_handoff_reason } : {}),
              },
            };
          });
        }
        applyDockLiveTask(event);
      },
      onAiState: (event) => {
        setAiStates((current) => {
          const existing = current[event.task_id];
          if (!existing) {
            return current;
          }
          return {
            ...current,
            [event.task_id]: {
              ...existing,
              ai_enabled: event.ai_enabled,
              handoff_reason: event.ai_handoff_reason,
              auto_reply_count: event.auto_reply_count,
            },
          };
        });
        applyDockAiState(event);
      },
      onRefresh: () => undefined,
    });
  }, []);

  const memberKey = windows.map((item) => item.task.member?.id ?? "").join("|");
  useEffect(() => {
    const ids = [...new Set(memberKey.split("|").filter(Boolean))];
    let ignore = false;
    for (const id of ids) {
      void api<{ items: { label: string; points: number | null }[] }>(`/api/v1/vip-customers/${id}/care-labels?limit=20`)
        .then((list) => {
          if (ignore) {
            return;
          }
          const hit = list.items.find((item) => item.label === "da_nhan_khuyen_mai");
          setPromo((current) => {
            const next = { ...current };
            if (hit) {
              next[id] = { points: hit.points ?? null };
            } else {
              delete next[id];
            }
            return next;
          });
        })
        .catch(() => undefined);
    }
    return () => {
      ignore = true;
    };
  }, [memberKey]);

  const expandedKey = windows.filter((item) => item.expanded).map((item) => item.task.id).join("|");
  useEffect(() => {
    const ids = expandedKey.split("|").filter(Boolean);
    let ignore = false;
    for (const id of ids) {
      void api<TaskAiState>(`/api/v1/tasks/${id}/ai-state`)
        .then((state) => {
          if (ignore) {
            return;
          }
          setAiStates((current) => ({ ...current, [id]: state }));
        })
        .catch(() => undefined);
    }
    return () => {
      ignore = true;
    };
  }, [expandedKey]);

  if (windows.length === 0) {
    return null;
  }

  function fail(_id: string, caught: unknown) {
    const problem = caught instanceof ApiError ? caught : new ApiError(0, "chat", caught instanceof Error ? caught.message : tr("Không gửi được", "无法发送"), "");
    if (problem.status === 401) {
      props.onUnauthorized();
      return;
    }
    if (problem.code === "mfa_setup_required") {
      props.onMfaSetup();
      return;
    }
    toastFail(problem.message);
  }

  async function setStatus(id: string, version: number, status: string) {
    setBusyId(id);
    try {
      const saved = await api<{ id: string; status: string; version: number }>(`/api/v1/tasks/${id}`, { method: "PATCH", body: { version, status } });
      patchDockTask(id, { status: saved.status, version: saved.version });
      await refresh(id);
      toastOk(tr(`Đã chuyển sang ${statusText(saved.status, tr)}.`, `已改为${statusText(saved.status, tr)}。`));
    } catch (caught) {
      fail(id, caught);
    } finally {
      setBusyId(null);
    }
  }

  async function reopen(id: string, version: number) {
    setBusyId(id);
    try {
      await api(`/api/v1/tasks/${id}/reopen`, { method: "POST", body: { version } });
      await refresh(id);
      toastOk(tr("Đã mở lại hội thoại.", "已重新打开会话。"));
    } catch (caught) {
      fail(id, caught);
    } finally {
      setBusyId(null);
    }
  }

  async function refresh(id: string) {
    try {
      const task = await api<DockTask>(`/api/v1/tasks/${id}`);
      replaceDockTask(task);
    } catch (caught) {
      fail(id, caught);
    }
  }

  async function loadOlder(task: DockTask): Promise<boolean> {
    if (!task.has_more || !task.older_cursor || olderFlight.current) {
      return false;
    }
    olderFlight.current = true;
    try {
      const page = await api<{ messages: DockMessage[]; older_cursor?: string | null; has_more?: boolean }>(`/api/v1/tasks/${task.id}?before=${encodeURIComponent(task.older_cursor)}`);
      prependDockMessages(task.id, page.messages, page.older_cursor ?? null, page.has_more === true);
      return true;
    } catch {
      return false;
    } finally {
      olderFlight.current = false;
    }
  }

  function stagePhoto(id: string, file: File) {
    if (file.size === 0 || file.size > 5 * 1024 * 1024 || !/^image\/(png|jpe?g|webp|gif)$/i.test(file.type)) {
      toastFail(tr("Ảnh PNG, JPEG, WEBP hoặc GIF, tối đa 5 MB", "仅支持 PNG、JPEG、WEBP 或 GIF，最大 5 MB"));
      return;
    }
    const url = URL.createObjectURL(file);
    setPhotos((current) => {
      const previous = current[id];
      if (previous) {
        URL.revokeObjectURL(previous.url);
      }
      return { ...current, [id]: { file, url } };
    });
  }

  function clearPhoto(id: string) {
    setPhotos((current) => {
      const previous = current[id];
      if (!previous) {
        return current;
      }
      URL.revokeObjectURL(previous.url);
      const next = { ...current };
      delete next[id];
      return next;
    });
  }

  async function markPromotion(task: DockTask, points: number) {
    const customerId = task.member?.id;
    if (!customerId || busyId) {
      return;
    }
    setBusyId(task.id);
    try {
      await api(`/api/v1/vip-customers/${customerId}/care-labels`, {
        method: "POST",
        body: { label: "da_nhan_khuyen_mai", note: "Đã nhận khuyến mãi", points },
      });
      setPromo((current) => ({ ...current, [customerId]: { points } }));
      toastOk(tr("Đã ghi nhận khuyến mãi.", "已记录已领优惠。"));
    } catch (caught) {
      fail(task.id, caught);
      throw caught;
    } finally {
      setBusyId(null);
    }
  }

  async function clearPromotion(task: DockTask) {
    const customerId = task.member?.id;
    if (!customerId || busyId) {
      return;
    }
    setBusyId(task.id);
    try {
      await api(`/api/v1/vip-customers/${customerId}/care-labels`, {
        method: "POST",
        body: { label: "da_nhan_khuyen_mai", note: "Gỡ khuyến mãi", clear: true },
      });
      setPromo((current) => {
        const next = { ...current };
        delete next[customerId];
        return next;
      });
      toastOk(tr("Đã gỡ thẻ khuyến mãi.", "已移除优惠标记。"));
    } catch (caught) {
      fail(task.id, caught);
      throw caught;
    } finally {
      setBusyId(null);
    }
  }

  async function send(id: string, task: DockTask, draft: string) {
    if (busyId) {
      return;
    }
    const photo = photos[id];
    if (photo) {
      await sendImage(id, task, photo.file, draft);
      return;
    }
    const text = draft.trim();
    if (text.length === 0 || busyId) {
      return;
    }
    setBusyId(id);
    const note = text.slice(0, 200);
    try {
      if (staffChatLive()) {
        const ack = await sendStaffReply({ task_id: id, version: task.version, body: text, care_note: note });
        setDockDraft(id, "");
        setAiStates((current) => (current[id] ? { ...current, [id]: { ...current[id], ai_enabled: false, handoff_reason: "staff_replied" } } : current));
        replaceDockTask({
          ...task,
          version: ack.version || task.version,
          status: ack.task_status || task.status,
          ai_enabled: false,
          ai_handoff_reason: "staff_replied",
          messages: task.messages.some((message) => message.id === ack.message_id)
            ? task.messages
            : [...task.messages, { id: ack.message_id, sender_type: "agent", body: text, created_at: new Date().toISOString() }],
        });
        return;
      }
      await api(`/api/v1/tasks/${id}/messages`, {
        method: "POST",
        body: { version: task.version, body: text, care_label: "da_lien_he_lai", care_note: note },
      });
      setDockDraft(id, "");
      setAiStates((current) => (current[id] ? { ...current, [id]: { ...current[id], ai_enabled: false, handoff_reason: "staff_replied" } } : current));
      await refresh(id);
    } catch (caught) {
      fail(id, caught);
    } finally {
      setBusyId(null);
    }
  }

  async function toggleDockAi(id: string, next: boolean) {
    if (aiBusyId) {
      return;
    }
    setAiBusyId(id);
    try {
      const updated = await api<TaskAiState>(`/api/v1/tasks/${id}/ai-state`, {
        method: "PUT",
        body: { ai_enabled: next },
      });
      setAiStates((current) => ({ ...current, [id]: updated }));
      patchDockTask(id, { ai_enabled: updated.ai_enabled, ai_handoff_reason: updated.handoff_reason });
      toastOk(next ? tr("Đã bật lại ABCVIP AI cho hội thoại này.", "已重新开启此会话的 ABCVIP AI。") : tr("CSKH đã tiếp quản (ABCVIP AI đã tắt).", "客服已接管（ABCVIP AI 已关闭）。"));
    } catch (caught) {
      fail(id, caught);
    } finally {
      setAiBusyId(null);
    }
  }

  async function suggestAi(id: string) {
    if (suggestingId) {
      return;
    }
    setSuggestingId(id);
    try {
      const res = await api<{ answer: string; usage: { total_tokens: number }; latency_ms: number }>(`/api/v1/tasks/${id}/ai-suggest`, {
        method: "POST",
        body: {},
      });
      setDockDraft(id, res.answer);
      toastOk(tr(`Đã tạo gợi ý AI (${res.usage.total_tokens.toLocaleString("vi-VN")} tokens).`, `已生成 AI 建议（${res.usage.total_tokens.toLocaleString("vi-VN")} tokens）。`));
    } catch (caught) {
      fail(id, caught);
    } finally {
      setSuggestingId(null);
    }
  }

  async function recall(id: string, task: DockTask, messageId: string) {
    setBusyId(id);
    try {
      const saved = await api<{ version: number; body: string }>(`/api/v1/tasks/${id}/messages/${messageId}/recall`, {
        method: "POST",
        body: { version: task.version },
      });
      applyDockRecall({ message_id: messageId, task_id: id, version: saved.version, body: saved.body });
      toastOk(tr("Đã thu hồi tin.", "已撤回消息。"));
    } catch (caught) {
      fail(id, caught);
    } finally {
      setBusyId(null);
    }
  }

  async function sendImage(id: string, task: DockTask, file: File, caption: string) {
    if (file.size === 0 || file.size > 5 * 1024 * 1024) {
      toastFail(tr("Ảnh tối đa 5 MB", "图片不能超过 5 MB"));
      return;
    }
    setBusyId(id);
    const params = new URLSearchParams({ version: String(task.version) });
    if (caption.trim()) {
      params.set("caption", caption.trim());
    }
    try {
      const saved = await api<{ message_id: string; version: number; status: string; body: string }>(`/api/v1/tasks/${id}/images?${params}`, {
        method: "POST",
        body: file,
      });
      setDockDraft(id, "");
      clearPhoto(id);
      setAiStates((current) => (current[id] ? { ...current, [id]: { ...current[id], ai_enabled: false, handoff_reason: "staff_replied" } } : current));
      replaceDockTask({
        ...task,
        version: saved.version || task.version,
        status: saved.status || task.status,
        ai_enabled: false,
        ai_handoff_reason: "staff_replied",
        messages: task.messages.some((message) => message.id === saved.message_id)
          ? task.messages
          : [...task.messages, { id: saved.message_id, sender_type: "agent", body: saved.body, created_at: new Date().toISOString(), has_image: true }],
      });
    } catch (caught) {
      fail(id, caught);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="chat-dock">
      {windows.map((chat) => {
        const open = OPEN_STATUS.has(chat.task.status);
        const canHandle = props.canUpdate && open && (props.canManageAny || chat.task.assignee_user_id === props.selfId);
        const canReopen = props.canUpdate && chat.task.channel === "telegram" && chat.task.status === "COMPLETED" && (props.canManageAny || !chat.task.assignee_user_id || chat.task.assignee_user_id === props.selfId);
        const name = guestName(chat.task, tr);
        const nextStatuses = NEXT_STATUS[chat.task.status] ?? [];
        const dockAi = aiStates[chat.task.id] ?? null;
        const effectiveAiEnabled = dockAi ? dockAi.ai_enabled : chat.task.ai_enabled;
        const effectiveHandoffReason = dockAi ? dockAi.handoff_reason : chat.task.ai_handoff_reason;
        const isHandoff = isOpenTaskStatus(chat.task.status) && effectiveAiEnabled === false && isAiHandoffReason(effectiveHandoffReason);
        const showAiControl = Boolean(dockAi?.dify_enabled && dockAi.auto_reply_enabled);
        if (!chat.expanded) {
          return (
            <button
              key={chat.task.id}
              type="button"
              className={chat.alert || isHandoff ? "chat-dock__bubble chat-dock__bubble--alert" : "chat-dock__bubble"}
              title={isHandoff ? `${tr("AI chuyển CSKH", "AI 转人工")} · ${guestWhere(chat.task, tr)}` : chat.alert ? `${tr("Tin mới", "新消息")} · ${guestWhere(chat.task, tr)}` : guestWhere(chat.task, tr)}
              onClick={() => {
                setDockExpanded(chat.task.id, true);
                markInboxRead(chat.task.id);
                reportTaskRead(chat.task.id);
                void refresh(chat.task.id);
              }}
            >
              <span className="chat-avatar" aria-hidden="true">
                {initial(name)}
              </span>
              <strong>{name}</strong>
              {chat.unread > 0 ? <span className="chat-dock__badge">{chat.unread}</span> : null}
            </button>
          );
        }
        return (
          <section key={chat.task.id} className={chat.alert ? "chat-dock__window chat-dock__window--alert" : "chat-dock__window"}>
            <header className="chat-dock__head">
              <div className="chat-dock__who">
                <span className="chat-avatar" aria-hidden="true">
                  {initial(name)}
                </span>
                <span>
                  <strong>{name}</strong>
                  <small>
                    {guestFacts(chat.task, tr)}
                    {guestPlace(chat.task) ? <span className="chat-dock__place">{guestPlace(chat.task)}</span> : null}
                  </small>
                  {chat.alert ? <em className="chat-dock__new">{tr("Tin mới", "新消息")}</em> : null}
                </span>
              </div>
              <div className="chat-dock__tools">
                <button type="button" title={tr("Thu nhỏ", "最小化")} onClick={() => setDockExpanded(chat.task.id, false)}>
                  <MinusOutlined />
                </button>
                <button type="button" title={tr("Đóng", "关闭")} onClick={() => closeDockChat(chat.task.id)}>
                  <CloseOutlined />
                </button>
              </div>
            </header>
            {(canHandle && (nextStatuses.length > 0 || showAiControl)) || ((canHandle || props.canEditPromotion) && chat.task.member?.id) ? (
              <div className="chat-dock__actions">
                <AiTakeoverControl
                  compact
                  aiState={dockAi}
                  handoffReason={chat.task.ai_handoff_reason}
                  canHandle={canHandle}
                  busy={aiBusyId === chat.task.id}
                  onToggle={(next) => void toggleDockAi(chat.task.id, next)}
                />
                {(canHandle || props.canEditPromotion) && chat.task.member?.id ? (
                  <PromotionButton
                    size="small"
                    recorded={Boolean(promo[chat.task.member.id])}
                    points={promo[chat.task.member.id]?.points ?? null}
                    canEdit={props.canEditPromotion}
                    busy={busyId === chat.task.id}
                    onSave={(points) => markPromotion(chat.task, points)}
                    onClear={() => clearPromotion(chat.task)}
                  />
                ) : null}
                {nextStatuses.map((status) => (
                  <Button key={status} size="small" disabled={busyId === chat.task.id} onClick={() => void setStatus(chat.task.id, chat.task.version, status)}>
                    {statusText(status, tr)}
                  </Button>
                ))}
              </div>
            ) : null}
            <AiHandoffBanner
              compact
              status={chat.task.status}
              aiEnabled={effectiveAiEnabled}
              handoffReason={effectiveHandoffReason}
              autoReplyActive={showAiControl}
              canTakeover={canHandle}
            />
            <DockThread
              taskId={chat.task.id}
              messages={chat.task.messages}
              hasMore={chat.task.has_more === true}
              canRecall={canHandle}
              busy={busyId === chat.task.id}
              onRecall={(messageId) => void recall(chat.task.id, chat.task, messageId)}
              onOlder={() => loadOlder(chat.task)}
            />
            {canHandle ? (
              <form
                className="chat-dock__compose"
                onSubmit={(event) => {
                  event.preventDefault();
                  void send(chat.task.id, chat.task, chat.draft);
                }}
                onPaste={(event) => {
                  const file = imageFromPaste(event.clipboardData);
                  if (!file || busyId === chat.task.id) {
                    return;
                  }
                  event.preventDefault();
                  stagePhoto(chat.task.id, file);
                }}
              >
                <StagedPhoto url={photos[chat.task.id]?.url ?? ""} removeLabel={tr("Bỏ ảnh", "移除图片")} onRemove={() => clearPhoto(chat.task.id)} />
                <Input.TextArea
                  value={chat.draft}
                  rows={2}
                  placeholder={chat.task.channel === "telegram" ? tr("Nhắn hoặc dán ảnh, ấn Enter để gửi", "输入或粘贴图片，按 Enter 发送") : tr("Nhắn hoặc dán ảnh, ấn Enter để gửi", "输入或粘贴图片，按 Enter 发送")}
                  onFocus={() => noteDockFocus(chat.task.id)}
                  onBlur={() => noteDockFocus(null)}
                  onChange={(event) => setDockDraft(chat.task.id, event.target.value)}
                  onKeyDown={(event: KeyboardEvent<HTMLTextAreaElement>) => {
                    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) {
                      return;
                    }
                    event.preventDefault();
                    void send(chat.task.id, chat.task, chat.draft);
                  }}
                />
                <label className="chat-photo-send" title={tr("Chọn ảnh, ấn Enter để gửi", "选择图片，按 Enter 发送")} aria-label={tr("Chọn ảnh", "选择图片")}>
                  <PictureOutlined />
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    disabled={busyId === chat.task.id}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.currentTarget.value = "";
                      if (file) {
                        stagePhoto(chat.task.id, file);
                      }
                    }}
                  />
                </label>
                <Button
                  icon={<RobotOutlined />}
                  loading={suggestingId === chat.task.id}
                  disabled={busyId === chat.task.id}
                  title={tr("Gợi ý câu trả lời bằng AI", "使用 AI 生成建议回复")}
                  onClick={() => void suggestAi(chat.task.id)}
                />
                <Button type="primary" htmlType="submit" loading={busyId === chat.task.id} disabled={chat.draft.trim().length === 0 && !photos[chat.task.id]}>
                  {tr("Gửi", "发送")}
                </Button>
              </form>
            ) : (
              <>
                {canReopen ? (
                  <div className="chat-dock__actions">
                    <Button size="small" type="primary" loading={busyId === chat.task.id} onClick={() => void reopen(chat.task.id, chat.task.version)}>
                      {tr("Mở lại", "重新打开")}
                    </Button>
                  </div>
                ) : null}
                <p className="chat-dock__note">{open ? tr("Hội thoại đang của nhân viên khác.", "会话目前由其他员工负责。") : canReopen ? tr("Hội thoại Telegram đã đóng. Mở lại để nhắn tiếp.", "Telegram 会话已关闭。重新打开后可继续发送。") : tr("Hội thoại đã đóng.", "会话已关闭。")}</p>
              </>
            )}
          </section>
        );
      })}
    </div>
  );
}

function DockThread(props: { taskId: string; messages: DockMessage[]; hasMore: boolean; canRecall: boolean; busy: boolean; onRecall: (messageId: string) => void; onOlder: () => Promise<boolean> }) {
  const tr = useTr();
  const ref = useRef<HTMLDivElement>(null);
  const restore = useRef<{ height: number; top: number } | null>(null);
  const loadingOlder = useRef(false);
  const last = props.messages.at(-1)?.id;
  const oldest = props.messages[0]?.id;
  useLayoutEffect(() => {
    const node = ref.current;
    const mark = restore.current;
    if (!node || !mark) {
      return;
    }
    node.scrollTop = node.scrollHeight - mark.height + mark.top;
    restore.current = null;
  }, [oldest]);
  useEffect(() => {
    const node = ref.current;
    if (!node || restore.current) {
      return;
    }
    node.scrollTop = node.scrollHeight;
  }, [last]);
  return (
    <div
      className="chat-dock__thread"
      ref={ref}
      onScroll={() => {
        const node = ref.current;
        if (!node || loadingOlder.current || !props.hasMore || node.scrollTop > 48) {
          return;
        }
        loadingOlder.current = true;
        restore.current = { height: node.scrollHeight, top: node.scrollTop };
        void props.onOlder().then((loaded) => {
          if (!loaded) {
            restore.current = null;
          }
        }).finally(() => {
          loadingOlder.current = false;
        });
      }}
    >
      {props.hasMore ? <p className="chat-empty">{tr("Kéo lên để xem tin cũ", "向上滑动查看更早的消息")}</p> : null}
      {props.messages.map((message, index) => {
        const kind = message.sender_type === "customer" ? "customer" : message.sender_type === "bot" ? "bot" : "agent";
        return (
          <article key={message.id} className={`chat-bubble chat-bubble--${kind}`}>
            {kind === "bot" ? <span className="chat-who">Bot</span> : null}
            <ChatBody taskId={props.taskId} message={message} />
            <time>{message.created_at ? formatStamp(message.created_at) : ""}</time>
            {props.canRecall && kind === "agent" && message.body !== "Tin nhắn đã được thu hồi" ? (
              <Popconfirm title={tr("Thu hồi tin này?", "撤回这条消息？")} okText={tr("Thu hồi", "撤回")} cancelText={tr("Không", "取消")} onConfirm={() => props.onRecall(message.id)}>
                <button type="button" className="chat-recall" disabled={props.busy}>
                  {tr("Thu hồi", "撤回")}
                </button>
              </Popconfirm>
            ) : null}
            {showReadMark(props.messages, index, (item) => item.sender_type === "agent") ? <span className="chat-read">{tr("Đã đọc", "已读")}</span> : null}
          </article>
        );
      })}
    </div>
  );
}
