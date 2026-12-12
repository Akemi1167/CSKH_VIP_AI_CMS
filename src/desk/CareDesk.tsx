import { DownloadOutlined, MessageOutlined } from "@ant-design/icons";
import { Button, DatePicker, Drawer, Segmented, Select, Table, Typography } from "antd";
import type { TableColumnsType } from "antd";
import type { Dayjs } from "dayjs";
import dayjs from "dayjs";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "../api.ts";
import { careChoices, careLabelName, formatStamp } from "../copy.ts";
import type { Staff } from "../types.ts";
import { formatPoints } from "./PromotionButton.tsx";
import { ErrorAlert } from "../ui.tsx";
import { ChatBody } from "./ChatBody.tsx";
import { useTr } from "./language.tsx";
import { ListPager, clientPagination } from "./pager.tsx";
import { QuickChatBoard } from "./QuickChatBoard.tsx";

type Reminder = { id: string; customer_ref: string; site: string | null; due_on: string };
type HistoryItem = {
  id: string;
  customer_ref: string;
  game_account: string | null;
  site: string | null;
  label: string;
  note: string;
  points?: number | null;
  callback_at: string | null;
  actor_name: string | null;
  created_at: string;
  task_id?: string | null;
  flow?: CareFlow[];
};
type CareFlow = { name: string; at: string };
type Personal = { day: string; from?: string; to?: string; touched: number; callbacks: number; success: number };
type DateMode = "all" | "day" | "range";

const CONTACT_LABELS = new Set(["da_lien_he_lai", "hen_lien_he_lai"]);

function vietnamToday(): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${read("year")}-${read("month")}-${read("day")}`;
}

function dayLabel(value: string): string {
  const [year, month, day] = value.split("-");
  return year && month && day ? `${day}/${month}/${year}` : value;
}

export function CareHome(props: { canReadTasks: boolean; canReport: boolean; onUnauthorized: () => void; onMfaSetup: () => void }) {
  const tr = useTr();
  const [openTasks, setOpenTasks] = useState<number | null>(null);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [report, setReport] = useState<Personal | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);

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
    let ignore = false;
    setLoading(true);
    const jobs: Promise<void>[] = [];
    if (props.canReport) {
      jobs.push(
        api<Personal>(`/api/v1/care/report?day=${vietnamToday()}`).then((result) => {
          if (!ignore) {
            setReport(result);
          }
        }),
      );
    }
    if (props.canReadTasks) {
      jobs.push(
        api<{ items: unknown[] }>("/api/v1/tasks").then((result) => {
          if (!ignore) {
            setOpenTasks(result.items.length);
          }
        }),
        api<{ items: Reminder[] }>("/api/v1/care/callbacks").then((result) => {
          if (!ignore) {
            setReminders(result.items);
          }
        }),
      );
    }
    Promise.all(jobs)
      .catch((caught: unknown) => {
        if (ignore) {
          return;
        }
        const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tải được tổng quan", "无法加载总览"), "");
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
  }, [failAuth, props.canReadTasks, props.canReport]);

  return (
    <section>
      <div className="page-header">
        <div>
          <Typography.Title level={3} className="page-header__title">
            {tr("Tổng quan", "总览")}
          </Typography.Title>
          <Typography.Text type="secondary">{tr("Việc đang mở, lịch hẹn và kết quả chăm sóc của bạn trong hôm nay.", "今天的未完成工作、预约和您的关怀结果。")}</Typography.Text>
        </div>
      </div>
      {error ? <ErrorAlert error={error} /> : null}
      <div className="shift-grid">
        {props.canReadTasks ? (
          <article className="shift-card">
            <p className="shift-card__label">{tr("Việc đang mở", "未完成")}</p>
            <p className="shift-card__hours">{loading && openTasks === null ? "…" : (openTasks ?? 0)}</p>
          </article>
        ) : null}
        {props.canReadTasks ? (
          <article className="shift-card">
            <p className="shift-card__label">{tr("Việc hẹn", "预约")}</p>
            <p className="shift-card__hours">{loading && reminders.length === 0 && !error ? "…" : reminders.length}</p>
          </article>
        ) : null}
        {props.canReport ? (
          <article className="shift-card">
            <p className="shift-card__label">{tr("Đã liên hệ hôm nay", "今日已联系")}</p>
            <p className="shift-card__hours">{report?.touched ?? (loading ? "…" : 0)}</p>
          </article>
        ) : null}
        {props.canReport ? (
          <article className="shift-card">
            <p className="shift-card__label">{tr("Thành công hôm nay", "今日成功")}</p>
            <p className="shift-card__hours">{report?.success ?? (loading ? "…" : 0)}</p>
          </article>
        ) : null}
      </div>
      {reminders.length > 0 ? (
        <>
          <Typography.Title level={5}>{tr("Sắp đến hạn liên hệ", "即将联系")}</Typography.Title>
          <Table
            rowKey="id"
            size="middle"
            pagination={clientPagination}
            dataSource={reminders}
            columns={[
              { title: tr("Hội viên", "会员"), dataIndex: "customer_ref", ellipsis: true },
              { title: tr("Trang", "站点"), dataIndex: "site", width: 110, render: (value: string | null) => value || "—" },
              { title: tr("Hẹn", "预约"), dataIndex: "due_on", width: 140, render: (value: string) => dayLabel(value) },
            ]}
          />
        </>
      ) : null}
    </section>
  );
}

export function ContactBoard(props: { onUnauthorized: () => void; onMfaSetup: () => void }) {
  const tr = useTr();
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [contacts, setContacts] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);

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

  const load = useCallback(async () => {
    const [calls, history] = await Promise.all([
      api<{ items: Reminder[] }>("/api/v1/care/callbacks"),
      api<{ items: HistoryItem[] }>("/api/v1/care/history?limit=100"),
    ]);
    setReminders(calls.items);
    setContacts(history.items.filter((item) => CONTACT_LABELS.has(item.label)));
    setError(null);
  }, []);

  useEffect(() => {
    let ignore = false;
    setLoading(true);
    load()
      .catch((caught: unknown) => {
        if (ignore) {
          return;
        }
        const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tải được liên hệ", "无法加载联系记录"), "");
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
  }, [failAuth, load]);

  return (
    <section>
      <div className="page-header">
        <div>
          <Typography.Title level={3} className="page-header__title">
            {tr("Cuộc gọi & liên hệ", "通话与联系")}
          </Typography.Title>
          <Typography.Text type="secondary">{tr("Lịch hẹn còn mở và các lần đã liên hệ hoặc hẹn lại.", "未完成的预约，以及已联系或改约的记录。")}</Typography.Text>
        </div>
        <Button onClick={() => void load().catch(() => undefined)}>{tr("Tải lại", "刷新")}</Button>
      </div>
      {error ? <ErrorAlert error={error} /> : null}
      <Typography.Title level={5}>{tr("Việc hẹn", "预约")}</Typography.Title>
      <Table
        rowKey="id"
        size="middle"
        loading={loading}
        pagination={clientPagination}
        dataSource={reminders}
        locale={{ emptyText: loading ? " " : tr("Không có lịch hẹn.", "没有预约。") }}
        columns={[
          { title: tr("Hội viên", "会员"), dataIndex: "customer_ref", ellipsis: true },
          { title: tr("Trang", "站点"), dataIndex: "site", width: 110, render: (value: string | null) => value || "—" },
          { title: tr("Hẹn", "预约"), dataIndex: "due_on", width: 140, render: (value: string) => dayLabel(value) },
        ]}
      />
      <Typography.Title level={5} style={{ marginTop: 24 }}>
        {tr("Đã liên hệ", "已联系")}
      </Typography.Title>
      <HistoryTable loading={loading} items={contacts} emptyText={tr("Chưa có lần liên hệ.", "还没有联系记录。")} />
    </section>
  );
}

export function CareHistoryBoard(props: { canPickStaff: boolean; onUnauthorized: () => void; onMfaSetup: () => void }) {
  const tr = useTr();
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [label, setLabel] = useState("");
  const [staffId, setStaffId] = useState("");
  const [mode, setMode] = useState<DateMode>("all");
  const [day, setDay] = useState<Dayjs>(dayjs(vietnamToday()));
  const [range, setRange] = useState<[Dayjs, Dayjs]>([dayjs(vietnamToday()), dayjs(vietnamToday())]);
  const span = spanOf(mode, day, range);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [error, setError] = useState<ApiError | null>(null);
  const [quick, setQuick] = useState(false);
  const [thread, setThread] = useState<HistoryChat | null>(null);
  const [threadFlow, setThreadFlow] = useState<CareFlow[]>([]);
  const [threadOpen, setThreadOpen] = useState(false);
  const [threadLoading, setThreadLoading] = useState(false);
  const openingChat = useRef(false);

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
    if (!props.canPickStaff) {
      return;
    }
    let ignore = false;
    api<{ items: Staff[] }>("/api/v1/admin/staff")
      .then((result) => {
        if (!ignore) {
          setStaff(result.items.filter((person) => person.status === "active"));
        }
      })
      .catch((caught: unknown) => {
        const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tải được nhân viên", "无法加载员工"), "");
        if (!ignore && !failAuth(problem)) {
          setError(problem);
        }
      });
    return () => {
      ignore = true;
    };
  }, [failAuth, props.canPickStaff]);

  useEffect(() => {
    let ignore = false;
    setLoading(true);
    if (span && rangeTooLong(span.from, span.to)) {
      setItems([]);
      setTotal(0);
      setLoading(false);
      setError(new ApiError(400, "validation_error", tr("Khoảng thống kê tối đa 31 ngày", "统计范围最多 31 天"), ""));
      return;
    }
    api<{ items: HistoryItem[]; total?: number }>(`/api/v1/care/history?${historyQuery(page, label, props.canPickStaff ? staffId : "", undefined, span?.from, span?.to)}`)
      .then((result) => {
        if (!ignore) {
          setItems(result.items);
          setTotal(result.total ?? result.items.length);
          setError(null);
        }
      })
      .catch((caught: unknown) => {
        if (ignore) {
          return;
        }
        const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tải được lịch sử", "无法加载记录"), "");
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
  }, [failAuth, label, page, props.canPickStaff, span?.from, span?.to, staffId]);

  async function download() {
    setExporting(true);
    setError(null);
    try {
      if (span && rangeTooLong(span.from, span.to)) {
        setError(new ApiError(400, "validation_error", tr("Khoảng thống kê tối đa 31 ngày", "统计范围最多 31 天"), ""));
        return;
      }
      const result = await api<{ items: HistoryItem[] }>(`/api/v1/care/history?${historyQuery(undefined, label, props.canPickStaff ? staffId : "", 5000, span?.from, span?.to)}`);
      saveCsv("lich-su-cham-soc.csv", [
        [tr("Lúc", "时间"), tr("Tài khoản", "账号"), tr("Trang", "站点"), tr("Nhãn", "标签"), tr("Điểm", "点数"), tr("Ghi chú", "备注"), tr("Người ghi", "记录人"), tr("Luồng", "流转")],
        ...result.items.map((row) => [
          formatStamp(row.created_at),
          row.game_account || row.customer_ref,
          row.site || "",
          careLabelName(row.label),
          row.points ? formatPoints(row.points) : "",
          row.note,
          row.actor_name || "",
          row.flow?.map((step) => step.name).join(" → ") || "",
        ]),
      ]);
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tải được file", "无法下载文件"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setExporting(false);
    }
  }

  async function openHistoryChat(row: HistoryItem) {
    if (openingChat.current) {
      return;
    }
    openingChat.current = true;
    setThreadOpen(true);
    setThread(null);
    setThreadFlow(row.flow ?? []);
    setThreadLoading(true);
    setError(null);
    try {
      let taskId = row.task_id ?? null;
      if (!taskId) {
        const listed = await api<{ items: { task_id: string | null }[] }>(`/api/v1/care/history/chats?customer_ref=${encodeURIComponent(row.customer_ref)}&page=1`);
        taskId = listed.items[0]?.task_id ?? null;
      }
      if (!taskId) {
        setThreadOpen(false);
        setError(new ApiError(404, "not_found", tr("Dòng này chưa có hội thoại.", "这一行还没有会话。"), ""));
        return;
      }
      const detail = await api<HistoryChat>(`/api/v1/admin/chat-history/${taskId}`);
      setThread(detail);
    } catch (caught) {
      setThreadOpen(false);
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không mở được hội thoại", "无法打开会话"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      openingChat.current = false;
      setThreadLoading(false);
    }
  }

  const labelOptions = [{ value: "", label: tr("Mọi trạng thái", "全部状态") }, ...careChoices().map((item) => ({ value: item.value, label: item.label }))];
  const staffOptions = [{ value: "", label: tr("Mọi nhân viên", "全部员工") }, ...staff.map((person) => ({ value: person.id, label: person.display_name || person.username }))];

  return (
    <section>
      <div className="page-header">
        <div>
          <Typography.Title level={3} className="page-header__title">
            {tr("Lịch sử chăm sóc", "关怀记录")}
          </Typography.Title>
          <Typography.Text type="secondary">{tr("Nhãn chăm sóc mới nhất. Người có quyền xem hội viên thấy mọi người; còn lại chỉ thấy việc của mình.", "最新关怀标签。可查看会员的人能看到全部，其他人只看到自己的工作。")}</Typography.Text>
        </div>
        <div className="filter-bar__fields">
          <Button icon={<MessageOutlined />} onClick={() => setQuick(true)}>
            {tr("Xem chat nhanh", "快速查看聊天")}
          </Button>
          <Button icon={<DownloadOutlined />} loading={exporting} onClick={() => void download()}>
            {tr("Tải về", "下载")}
          </Button>
        </div>
      </div>
      <div className="filter-bar">
        <div className="filter-bar__fields">
          <CareDates
            allowAll
            mode={mode}
            day={day}
            range={range}
            onMode={(value) => { setMode(value); setPage(1); }}
            onDay={(value) => { setDay(value); setPage(1); }}
            onRange={(value) => { setRange(value); setPage(1); }}
          />
          <Select value={label} options={labelOptions} style={{ minWidth: 220 }} onChange={(value: string) => { setLabel(value); setPage(1); }} />
          {props.canPickStaff ? (
            <Select
              showSearch
              optionFilterProp="label"
              value={staffId}
              options={staffOptions}
              style={{ minWidth: 220 }}
              onChange={(value: string) => { setStaffId(value); setPage(1); }}
            />
          ) : null}
        </div>
      </div>
      <p className="page-note">{tr("Chọn một ngày hoặc khoảng tối đa 31 ngày, giờ Việt Nam. Chọn Thành công để theo dõi khách đã cộng khuyến. Nhân viên chỉ tải về trạng thái mình đã xử lý, tối đa 5000 dòng.", "选择一天或最多 31 天的范围，按越南时间。选择成功可跟踪已计入优惠的会员。员工只能下载自己处理过的状态，最多 5000 行。")}</p>
      {error ? <ErrorAlert error={error} /> : null}
      <HistoryTable loading={loading} items={items} emptyText={tr("Chưa có lịch sử.", "还没有记录。")} paged onOpen={(row) => void openHistoryChat(row)} />
      <ListPager page={page} total={total} disabled={loading} onChange={setPage} />
      <Drawer
        title={tr("Xem chat nhanh", "快速查看聊天")}
        open={quick}
        width={1080}
        destroyOnHidden
        onClose={() => setQuick(false)}
      >
        {quick ? (
          <QuickChatBoard
            key={`${label}|${staffId}|${span?.from ?? ""}|${span?.to ?? ""}`}
            onUnauthorized={props.onUnauthorized}
            onMfaSetup={props.onMfaSetup}
            label={label}
            userId={props.canPickStaff ? staffId : ""}
            from={span?.from}
            to={span?.to}
          />
        ) : null}
      </Drawer>
      <Drawer
        title={thread?.account || tr("Hội thoại", "会话")}
        open={threadOpen}
        width={420}
        onClose={() => {
          setThreadOpen(false);
          setThread(null);
          setThreadFlow([]);
        }}
      >
        <CareFlowList steps={threadFlow} />
        <div className="chat-thread quick-chat__thread">
          {threadLoading ? <p className="chat-empty">{tr("Đang mở hội thoại…", "正在打开会话…")}</p> : null}
          {!threadLoading && thread && thread.messages.length === 0 ? <p className="chat-empty">{tr("Chưa có tin nhắn.", "还没有消息。")}</p> : null}
          {thread?.messages.map((message) => {
            const side = message.sender_type === "customer" ? "customer" : message.sender_type === "agent" ? "agent" : "bot";
            return (
              <article key={message.id} className={`chat-bubble chat-bubble--${side}`}>
                <ChatBody taskId={thread.task_id} message={message} />
                <time>{formatStamp(message.created_at)}</time>
              </article>
            );
          })}
        </div>
      </Drawer>
    </section>
  );
}

export function PersonalReportBoard(props: { onUnauthorized: () => void; onMfaSetup: () => void }) {
  const tr = useTr();
  const [range, setRange] = useState<[Dayjs, Dayjs]>([dayjs(vietnamToday()), dayjs(vietnamToday())]);
  const span = { from: range[0].format("YYYY-MM-DD"), to: range[1].format("YYYY-MM-DD") };
  const [report, setReport] = useState<Personal | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);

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
    let ignore = false;
    if (!span || rangeTooLong(span.from, span.to)) {
      setReport(null);
      setLoading(false);
      setError(new ApiError(400, "validation_error", tr("Khoảng thống kê tối đa 31 ngày", "统计范围最多 31 天"), ""));
      return;
    }
    setLoading(true);
    const query = span.from === span.to ? `day=${span.from}` : `from=${span.from}&to=${span.to}`;
    api<Personal>(`/api/v1/care/report?${query}`)
      .then((result) => {
        if (!ignore) {
          setReport(result);
          setError(null);
        }
      })
      .catch((caught: unknown) => {
        if (ignore) {
          return;
        }
        const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tải được báo cáo", "无法加载报表"), "");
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
  }, [failAuth, span?.from, span?.to]);

  return (
    <section>
      <div className="page-header">
        <div>
          <Typography.Title level={3} className="page-header__title">
            {tr("Báo cáo cá nhân", "个人报表")}
          </Typography.Title>
          <Typography.Text type="secondary">
            {report?.from && report.to && report.from !== report.to
              ? tr(`Số hội viên đã liên hệ, số lần hẹn và số lần thành công từ ${dayLabel(report.from)} đến ${dayLabel(report.to)}, giờ Việt Nam.`, `${dayLabel(report.from)} 至 ${dayLabel(report.to)}（越南时间）的联系会员数、预约次数和成功次数。`)
              : tr("Số hội viên bạn đã liên hệ, số lần hẹn và số lần thành công trong ngày.", "当天您联系的会员数、预约次数和成功次数。")}
          </Typography.Text>
        </div>
      </div>
      <div className="filter-bar">
        <div className="filter-bar__fields">
          <DatePicker.RangePicker
            value={range}
            allowClear={false}
            onChange={(value) => {
              if (value?.[0] && value[1]) {
                setRange([value[0], value[1]]);
              }
            }}
          />
          <Typography.Text type="secondary">{tr("Tối đa 31 ngày, giờ Việt Nam.", "最多 31 天，越南时间。")}</Typography.Text>
        </div>
      </div>
      {error ? <ErrorAlert error={error} /> : null}
      <div className="shift-grid">
        <article className="shift-card">
          <p className="shift-card__label">{tr("Đã liên hệ", "已联系")}</p>
          <p className="shift-card__hours">{loading && !report ? "…" : (report?.touched ?? 0)}</p>
        </article>
        <article className="shift-card">
          <p className="shift-card__label">{tr("Hẹn liên hệ", "预约联系")}</p>
          <p className="shift-card__hours">{loading && !report ? "…" : (report?.callbacks ?? 0)}</p>
        </article>
        <article className="shift-card">
          <p className="shift-card__label">{tr("Thành công", "成功")}</p>
          <p className="shift-card__hours">{loading && !report ? "…" : (report?.success ?? 0)}</p>
        </article>
      </div>
    </section>
  );
}

type HistoryChat = {
  task_id: string;
  account: string;
  messages: { id: string; sender_type: string; body: string; created_at: string; has_image?: boolean; image_url?: string }[];
};

function CareFlowList(props: { steps: CareFlow[] }) {
  const tr = useTr();
  if (props.steps.length === 0) {
    return null;
  }
  return (
    <section className="care-flow">
      <p>{tr("Luồng giữ hội thoại", "会话流转")}</p>
      <ol>
        {props.steps.map((step, index) => (
          <li key={`${step.at}|${index}`}>
            <strong>{step.name}</strong>
            <time>{formatStamp(step.at)}</time>
          </li>
        ))}
      </ol>
    </section>
  );
}

function HistoryTable(props: { loading: boolean; items: HistoryItem[]; emptyText: string; paged?: boolean; onOpen?: (row: HistoryItem) => void }) {
  const tr = useTr();
  const columns: TableColumnsType<HistoryItem> = [
    { title: tr("Lúc", "时间"), dataIndex: "created_at", width: 160, render: (value: string) => formatStamp(value) },
    { title: tr("Tài khoản", "账号"), ellipsis: true, render: (_, row) => row.game_account || row.customer_ref },
    { title: tr("Trang", "站点"), dataIndex: "site", width: 100, render: (value: string | null) => value || "—" },
    { title: tr("Nhãn", "标签"), dataIndex: "label", width: 170, render: (value: string) => careLabelName(value) },
    { title: tr("Điểm", "点数"), dataIndex: "points", width: 110, align: "right", render: (value: number | null) => (value ? formatPoints(value) : "—") },
    { title: tr("Ghi chú", "备注"), dataIndex: "note", ellipsis: true },
    { title: tr("Người ghi", "记录人"), dataIndex: "actor_name", width: 140, render: (value: string | null) => value || "—" },
    {
      title: tr("Luồng", "流转"),
      width: 220,
      ellipsis: true,
      render: (_, row) => (row.flow && row.flow.length > 0 ? row.flow.map((step) => step.name).join(" → ") : "—"),
    },
  ];
  return (
    <Table
      rowKey="id"
      size="middle"
      loading={props.loading}
      columns={columns}
      dataSource={props.items}
      pagination={props.paged ? false : clientPagination}
      locale={{ emptyText: props.loading ? " " : props.emptyText }}
      rowClassName={props.onOpen ? "quick-chat__row" : undefined}
      onRow={props.onOpen ? (row) => ({ onClick: () => props.onOpen?.(row) }) : undefined}
    />
  );
}

function historyQuery(page: number | undefined, label: string, staffId: string, limit?: number, from?: string, to?: string): string {
  const params = new URLSearchParams();
  if (page) {
    params.set("page", String(page));
  }
  if (limit) {
    params.set("limit", String(limit));
  }
  if (label) {
    params.set("label", label);
  }
  if (staffId) {
    params.set("user_id", staffId);
  }
  if (from && to) {
    if (from === to) {
      params.set("day", from);
    } else {
      params.set("from", from);
      params.set("to", to);
    }
  }
  return params.toString();
}

function CareDates(props: {
  allowAll: boolean;
  mode: DateMode;
  day: Dayjs;
  range: [Dayjs, Dayjs];
  onMode: (mode: DateMode) => void;
  onDay: (value: Dayjs) => void;
  onRange: (value: [Dayjs, Dayjs]) => void;
}) {
  const tr = useTr();
  const options = [
    ...(props.allowAll ? [{ label: tr("Mọi ngày", "全部日期"), value: "all" }] : []),
    { label: tr("Một ngày", "一天"), value: "day" },
    { label: tr("Khoảng ngày", "日期范围"), value: "range" },
  ];
  return (
    <>
      <Segmented value={props.mode} options={options} onChange={(value) => props.onMode(value as DateMode)} />
      {props.mode === "day" ? <DatePicker value={props.day} allowClear={false} onChange={(value) => value && props.onDay(value)} /> : null}
      {props.mode === "range" ? (
        <DatePicker.RangePicker
          value={props.range}
          allowClear={false}
          onChange={(value) => {
            if (value?.[0] && value[1]) {
              props.onRange([value[0], value[1]]);
            }
          }}
        />
      ) : null}
    </>
  );
}

function spanOf(mode: DateMode, day: Dayjs, range: [Dayjs, Dayjs]): { from: string; to: string } | null {
  if (mode === "all") {
    return null;
  }
  if (mode === "day") {
    const value = day.format("YYYY-MM-DD");
    return { from: value, to: value };
  }
  return { from: range[0].format("YYYY-MM-DD"), to: range[1].format("YYYY-MM-DD") };
}

function rangeTooLong(from: string, to: string): boolean {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  return !Number.isFinite(start) || !Number.isFinite(end) || end < start || (end - start) / 86_400_000 > 30;
}

function saveCsv(name: string, rows: string[][]) {
  const text = rows.map((row) => row.map(csvCell).join(",")).join("\n");
  const blob = new Blob([`\uFEFF${text}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function csvCell(value: string): string {
  if (/[",\n]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}
