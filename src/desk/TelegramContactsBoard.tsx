import { Button, Form, Input, Select, Table, Typography } from "antd";
import type { TableColumnsType } from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "../api.ts";
import { formatStamp } from "../copy.ts";
import { ErrorAlert } from "../ui.tsx";
import { useTr } from "./language.tsx";
import { ListPager } from "./pager.tsx";

type Contact = {
  chat_id: string;
  username: string | null;
  game_account: string | null;
  site: string | null;
  phone_mask: string | null;
  linked: boolean;
  updated_at: string;
};

type SendResult = {
  targeted: number;
  sent: number;
  failed: number;
  truncated: boolean;
  failures: Array<{ username: string | null; game_account: string | null; reason: string }>;
};

export function TelegramContactsBoard(props: { onUnauthorized: () => void; onMfaSetup: () => void }) {
  const tr = useTr();
  const [q, setQ] = useState("");
  const [site, setSite] = useState("");
  const [linked, setLinked] = useState<"" | "linked" | "unlinked">("");
  const [items, setItems] = useState<Contact[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const filterRef = useRef({ q: "", site: "", linked: "" as "" | "linked" | "unlinked" });
  const [body, setBody] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [note, setNote] = useState<string | null>(null);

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
    [props.onMfaSetup, props.onUnauthorized],
  );

  const load = useCallback(async (filter: { q: string; site: string; linked: "" | "linked" | "unlinked" }, nextPage: number, resetPick: boolean) => {
    const params = new URLSearchParams();
    params.set("page", String(nextPage));
    if (filter.q.trim()) {
      params.set("q", filter.q.trim());
    }
    if (filter.site.trim()) {
      params.set("site", filter.site.trim().toUpperCase());
    }
    if (filter.linked) {
      params.set("linked", filter.linked);
    }
    const result = await api<{ items: Contact[]; total?: number }>(`/api/v1/admin/telegram/contacts?${params.toString()}`);
    setItems(result.items);
    setTotal(result.total ?? result.items.length);
    if (resetPick) {
      setPicked([]);
    }
    setError(null);
  }, []);

  useEffect(() => {
    let ignore = false;
    setLoading(true);
    load(filterRef.current, page, false)
      .catch((caught: unknown) => {
        if (ignore) {
          return;
        }
        const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tải được danh sách Telegram", "无法加载 Telegram 名单"), "");
        if (!failAuth(problem)) {
          setError(problem);
        }
      })
      .finally(() => {
        if (!ignore) {
          setLoading(false);
        }
      });
    return () => {
      ignore = true;
    };
  }, [failAuth, load, page]);

  async function applyFilter() {
    filterRef.current = { q, site, linked };
    if (page !== 1) {
      setPage(1);
      return;
    }
    setLoading(true);
    try {
      await load(filterRef.current, 1, true);
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tải được danh sách Telegram", "无法加载 Telegram 名单"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setLoading(false);
    }
  }

  async function send() {
    const text = body.trim();
    if (text.length < 1 || text.length > 1024) {
      setError(new ApiError(400, "validation_error", tr("Nội dung từ 1 đến 1024 ký tự.", "内容为 1 到 1024 个字符。"), ""));
      return;
    }
    setBusy(true);
    setNote(null);
    try {
      const result = await api<SendResult>("/api/v1/admin/telegram/broadcast", {
        method: "POST",
        body: {
          body: text,
          chat_ids: picked,
          ...(q.trim() ? { q: q.trim() } : {}),
          ...(site.trim() ? { site: site.trim().toUpperCase() } : {}),
          ...(linked ? { linked } : {}),
        },
      });
      const extra = result.truncated ? tr(" Chỉ gửi 100 tài khoản đầu.", " 只发送前 100 个账号。") : "";
      setNote(tr(`Đã gửi ${result.sent}, lỗi ${result.failed}.${extra}`, `已发送 ${result.sent}，失败 ${result.failed}。${extra}`));
      setError(null);
      if (result.sent > 0) {
        setBody("");
      }
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không gửi được tin Telegram", "无法发送 Telegram 消息"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setBusy(false);
    }
  }

  const columns: TableColumnsType<Contact> = [
    {
      title: tr("Tài khoản Telegram", "Telegram 账号"),
      dataIndex: "username",
      render: (value: string | null) => (value ? `@${value}` : tr("Chưa có username", "还没有用户名")),
    },
    { title: tr("Tài khoản game", "游戏账号"), dataIndex: "game_account", render: (value: string | null) => value || "—" },
    { title: tr("Đài", "站点"), dataIndex: "site", width: 110, render: (value: string | null) => value || "—" },
    { title: tr("Số", "号码"), dataIndex: "phone_mask", width: 140, render: (value: string | null) => value || "—" },
    { title: tr("Lần cuối", "最近"), dataIndex: "updated_at", width: 180, render: (value: string) => formatStamp(value) },
  ];

  return (
    <section>
      <div className="page-header">
        <div>
          <Typography.Title level={3} className="page-header__title">
            {tr("Liên hệ Telegram", "Telegram 联系人")}
          </Typography.Title>
          <Typography.Text type="secondary">
            {tr(
              "Khách đã nhắn bot. Lọc theo tài khoản Telegram hoặc tài khoản game, rồi để bot gửi một tin cho các tài khoản đã chọn.",
              "已给机器人发过消息的客户。按 Telegram 账号或游戏账号筛选，再让机器人给所选账号发一条消息。",
            )}
          </Typography.Text>
        </div>
      </div>
      <div className="filter-bar">
        <div className="filter-bar__fields">
          <Input value={q} placeholder={tr("Telegram hoặc tài khoản game", "Telegram 或游戏账号")} onChange={(event) => setQ(event.target.value)} onPressEnter={() => void applyFilter()} />
          <Input value={site} placeholder={tr("Đài", "站点")} style={{ width: 120 }} onChange={(event) => setSite(event.target.value.toUpperCase())} />
          <Select
            value={linked}
            style={{ width: 180 }}
            onChange={(value) => setLinked(value)}
            options={[
              { value: "", label: tr("Tất cả", "全部") },
              { value: "linked", label: tr("Đã gắn hội viên", "已绑定会员") },
              { value: "unlinked", label: tr("Chưa gắn hội viên", "未绑定会员") },
            ]}
          />
          <Button disabled={loading || busy} onClick={() => void applyFilter()}>
            {tr("Lọc", "筛选")}
          </Button>
        </div>
      </div>
      <Form className="filter-bar" layout="vertical">
        <Form.Item label={tr("Nội dung bot gửi", "机器人发送内容")} style={{ width: "100%", marginBottom: 8 }}>
          <Input.TextArea value={body} rows={3} maxLength={1024} onChange={(event) => setBody(event.target.value)} />
        </Form.Item>
        <Button type="primary" disabled={busy || body.trim().length === 0 || items.length === 0} onClick={() => void send()}>
          {tr(picked.length > 0 ? `Gửi cho ${picked.length} tài khoản đã chọn` : "Gửi cho danh sách đang lọc", picked.length > 0 ? `发送给已选的 ${picked.length} 个账号` : "发送给当前筛选名单")}
        </Button>
      </Form>
      {note ? <Typography.Paragraph>{note}</Typography.Paragraph> : null}
      {error ? <ErrorAlert error={error} /> : null}
      <Table
        rowKey="chat_id"
        size="middle"
        loading={loading}
        columns={columns}
        dataSource={items}
        rowSelection={{ selectedRowKeys: picked, onChange: (keys) => setPicked(keys.map(String)) }}
        pagination={false}
        locale={{ emptyText: tr("Chưa có khách nhắn bot.", "还没有客户给机器人发消息。") }}
      />
      <ListPager page={page} total={total} disabled={loading} onChange={setPage} />
    </section>
  );
}
