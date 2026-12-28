import { EyeOutlined, ExportOutlined } from "@ant-design/icons";
import { Drawer, Table, Typography } from "antd";
import type { TableColumnsType } from "antd";
import { useCallback, useEffect, useState } from "react";
import { ApiError, api } from "../api.ts";
import { ErrorAlert } from "../ui.tsx";
import { useTr } from "./language.tsx";
import { ListPager } from "./pager.tsx";
import { ChatBody } from "./ChatBody.tsx";
import { openDockChat } from "./chatDock.ts";

type QuickRow = {
  task_id: string | null;
  account: string;
  site: string | null;
  assigned_at: string | null;
  customer_body: string | null;
  customer_at: string | null;
  agent_body: string | null;
  agent_at: string | null;
  wait_seconds: number | null;
};

type QuickMessage = {
  id: string;
  sender_type: string;
  body: string;
  created_at: string;
  has_image: boolean;
};

type QuickDetail = {
  task_id: string;
  status: string;
  version: number;
  customer_ref: string;
  channel: string;
  assignee_user_id: string | null;
  assignee_name: string | null;
  account: string;
  site: string | null;
  assigned_at: string | null;
  messages: QuickMessage[];
};

type Listed = { items: QuickRow[]; total: number; page: number; page_size: number };

function vnParts(iso: string): { clock: string; date: string } {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return { clock: iso, date: "" };
  }
  return {
    clock: new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).format(date),
    date: new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Ho_Chi_Minh",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(date),
  };
}

function waitLabel(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${secs}s`;
  }
  return `${secs}s`;
}

export function QuickChatBoard(props: {
  onUnauthorized: () => void;
  onMfaSetup: () => void;
  label: string;
  userId: string;
  from?: string;
  to?: string;
}) {
  const tr = useTr();
  const [items, setItems] = useState<QuickRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [preview, setPreview] = useState<QuickDetail | null>(null);

  const failAuth = useCallback(
    (caught: ApiError) => {
      if (caught.status === 401) {
        props.onUnauthorized();
        return true;
      }
      if (caught.code === "mfa_setup_required") {
        props.onMfaSetup();
        return true;
      }
      return false;
    },
    [props.onUnauthorized, props.onMfaSetup],
  );

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const query = new URLSearchParams({ page: String(page) });
    if (props.label) {
      query.set("label", props.label);
    }
    if (props.userId) {
      query.set("user_id", props.userId);
    }
    if (props.from && props.to) {
      if (props.from === props.to) {
        query.set("day", props.from);
      } else {
        query.set("from", props.from);
        query.set("to", props.to);
      }
    }
    api<Listed>(`/api/v1/care/history/chats?${query.toString()}`)
      .then((result) => {
        if (!alive) {
          return;
        }
        setItems(result.items);
        setTotal(result.total);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (!alive) {
          return;
        }
        const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tải được hội thoại", "无法加载会话"), "");
        if (!failAuth(problem)) {
          setError(problem);
        }
      })
      .finally(() => {
        if (alive) {
          setLoading(false);
        }
      });
    return () => {
      alive = false;
    };
  }, [failAuth, page, props.from, props.label, props.to, props.userId, tr]);

  const openOne = useCallback(
    async (taskId: string | null, mode: "preview" | "dock") => {
      if (!taskId) {
        return;
      }
      setOpening(taskId);
      try {
        const detail = await api<QuickDetail>(`/api/v1/admin/chat-history/${taskId}`);
        if (mode === "dock") {
          openDockChat({
            id: detail.task_id,
            status: detail.status,
            version: detail.version,
            customer_ref: detail.customer_ref,
            channel: detail.channel,
            assignee_user_id: detail.assignee_user_id,
            assignee_name: detail.assignee_name,
            member: { game_account: detail.account, site: detail.site },
            messages: detail.messages,
          });
          return;
        }
        setPreview(detail);
      } catch (caught) {
        const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không mở được hội thoại", "无法打开会话"), "");
        if (!failAuth(problem)) {
          setError(problem);
        }
      } finally {
        setOpening(null);
      }
    },
    [failAuth, tr],
  );

  const columns: TableColumnsType<QuickRow> = [
    {
      title: "#",
      width: 48,
      render: (_value, _row, index) => (page - 1) * 20 + index + 1,
    },
    {
      title: tr("Tài khoản", "账号"),
      dataIndex: "account",
      width: 120,
      render: (value: string) => <span className="quick-chat__account">{value}</span>,
    },
    {
      title: tr("Chờ", "等待"),
      width: 120,
      render: (_value, row) => (
        <div className="quick-chat__wait">
          <strong>{row.wait_seconds == null ? "—" : waitLabel(row.wait_seconds)}</strong>
          <span>{tr("Tính từ Phân công", "从分配起算")}</span>
        </div>
      ),
    },
    {
      title: tr("Khách", "客户"),
      render: (_value, row) => {
        const when = row.customer_at ? vnParts(row.customer_at) : null;
        return (
          <div className="quick-chat__cell">
            <p>{row.customer_body || "—"}</p>
            {when ? <time>{when.clock} {when.date}</time> : null}
          </div>
        );
      },
    },
    {
      title: tr("Nhân viên", "客服"),
      render: (_value, row) => {
        const when = row.agent_at ? vnParts(row.agent_at) : null;
        return (
          <div className="quick-chat__cell">
            <p>{row.agent_body || "—"}</p>
            {when ? <time>{when.clock} {when.date}</time> : null}
          </div>
        );
      },
    },
    {
      title: tr("Phân công", "分配"),
      width: 120,
      render: (_value, row) => {
        const when = row.assigned_at ? vnParts(row.assigned_at) : null;
        if (!when) {
          return "—";
        }
        return (
          <div className="quick-chat__stamp">
            <strong>{when.clock}</strong>
            <span>{when.date}</span>
          </div>
        );
      },
    },
    {
      title: "",
      width: 96,
      render: (_value, row) => {
        const busy = opening === row.task_id;
        if (!row.task_id) {
          return "—";
        }
        return (
          <div className="quick-chat__actions">
            <button
              type="button"
              className="quick-chat__eye"
              disabled={busy}
              aria-label={tr("Xem chat nhanh", "快速查看")}
              onClick={(event) => {
                event.stopPropagation();
                void openOne(row.task_id, "preview");
              }}
            >
              <EyeOutlined />
            </button>
            <button
              type="button"
              className="quick-chat__jump"
              disabled={busy}
              aria-label={tr("Mở khung chat", "打开聊天")}
              onClick={(event) => {
                event.stopPropagation();
                void openOne(row.task_id, "dock");
              }}
            >
              <ExportOutlined />
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <section className="quick-chat">
      <Typography.Text type="secondary">
        {tr("Hội thoại của đúng danh sách đang lọc.", "当前筛选名单中的会话。")}
      </Typography.Text>
      {error ? <ErrorAlert error={error} /> : null}
      <Table
        className="quick-chat__table"
        rowKey={(row) => row.task_id ?? `${row.account}|${row.site ?? ""}|${row.assigned_at ?? ""}`}
        columns={columns}
        dataSource={items}
        loading={loading}
        pagination={false}
        locale={{ emptyText: tr("Danh sách đang lọc chưa có hội viên.", "当前筛选没有会员。") }}
        scroll={{ x: 860 }}
        rowClassName={(row) => (row.task_id ? "quick-chat__row" : "")}
        onRow={(row) => ({
          onClick: () => {
            if (row.task_id) {
              void openOne(row.task_id, "preview");
            }
          },
        })}
      />
      <ListPager page={page} total={total} disabled={loading} onChange={setPage} />
      <Drawer
        title={preview?.account ?? tr("Hội thoại", "会话")}
        open={preview !== null}
        width={420}
        onClose={() => setPreview(null)}
      >
        <div className="chat-thread quick-chat__thread">
          {preview?.messages.map((message) => {
            const when = vnParts(message.created_at);
            const side = message.sender_type === "customer" ? "customer" : message.sender_type === "agent" ? "agent" : "bot";
            return (
              <article key={message.id} className={`chat-bubble chat-bubble--${side}`}>
                <ChatBody taskId={preview.task_id} message={message} />
                <time>{when.clock} {when.date}</time>
              </article>
            );
          })}
        </div>
      </Drawer>
    </section>
  );
}
