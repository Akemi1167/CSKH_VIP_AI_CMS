import { ReloadOutlined, SettingOutlined, ThunderboltOutlined } from "@ant-design/icons";
import { Button, DatePicker, Progress, Select, Space, Table, Tabs, Tag, Tooltip, Typography } from "antd";
import type { TableColumnsType } from "antd";
import type { Dayjs } from "dayjs";
import dayjs from "dayjs";
import { useCallback, useEffect, useState } from "react";
import { ApiError, api } from "../api.ts";
import { formatStamp } from "../copy.ts";
import type { Staff } from "../types.ts";
import { ErrorAlert } from "../ui.tsx";
import { useTr } from "./language.tsx";
import { ListPager, clientPagination } from "./pager.tsx";

type UsageSummary = {
  total_calls: number;
  success_calls: number;
  error_calls: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  prompt_price: number;
  completion_price: number;
  total_price: number;
  currency: string;
  avg_tokens_per_call: number;
  avg_latency_ms: number;
  today_tokens: number;
  today_calls: number;
  today_price: number;
  daily_token_limit: number;
};

type DayRow = {
  day: string;
  calls: number;
  error_calls: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  total_price: number;
};

type StationRow = {
  station: string;
  calls: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  total_price: number;
};

type ModeRow = {
  mode: string;
  calls: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  total_price: number;
};

type ChannelRow = {
  channel: string;
  calls: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  total_price: number;
};

type StaffRow = {
  staff_user_id: string;
  staff_name: string;
  calls: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  total_price: number;
};

type LogRow = {
  id: string;
  created_at: string;
  mode: string;
  status: string;
  channel: string | null;
  station_code: string | null;
  task_id: string | null;
  customer_ref: string | null;
  staff_user_id: string | null;
  staff_name: string | null;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  total_price: number;
  currency: string;
  latency_ms: number;
  retriever_count: number;
  error_code: string | null;
  error_detail: string | null;
};

type UsageResponse = {
  from: string;
  to: string;
  summary: UsageSummary;
  by_day: DayRow[];
  by_station: StationRow[];
  by_mode: ModeRow[];
  by_channel: ChannelRow[];
  by_staff: StaffRow[];
  items: LogRow[];
  total: number;
  page: number;
  page_size: number;
};

function fmtNum(n: number): string {
  return n.toLocaleString("vi-VN");
}

function fmtPrice(price: number, currency = "USD"): string {
  const prefix = currency === "USD" ? "$" : `${currency} `;
  return `${prefix}${price.toFixed(5)}`;
}

export function AiUsageBoard(props: {
  canListStaff: boolean;
  canOpenConfig?: boolean;
  onOpenConfig?: () => void;
  onUnauthorized: () => void;
  onMfaSetup: () => void;
}) {
  const tr = useTr();
  const [range, setRange] = useState<[Dayjs, Dayjs]>([dayjs().subtract(6, "day"), dayjs()]);
  const [station, setStation] = useState<string>("");
  const [channel, setChannel] = useState<string>("");
  const [mode, setMode] = useState<string>("");
  const [status, setStatus] = useState<string>("");
  const [staffUserId, setStaffUserId] = useState<string>("");
  const [page, setPage] = useState(1);

  const [stations, setStations] = useState<string[]>([]);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [data, setData] = useState<UsageResponse | null>(null);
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
    void api<{ items: { code: string }[] }>("/api/v1/stations")
      .then((res) => {
        if (!ignore) {
          setStations(res.items.map((item) => item.code));
        }
      })
      .catch(() => undefined);
    if (props.canListStaff) {
      void api<{ items: Staff[] }>("/api/v1/admin/staff")
        .then((res) => {
          if (!ignore) {
            setStaffList(res.items);
          }
        })
        .catch(() => undefined);
    }
    return () => {
      ignore = true;
    };
  }, [props.canListStaff]);

  const load = useCallback(async () => {
    const params = new URLSearchParams({
      from: range[0].format("YYYY-MM-DD"),
      to: range[1].format("YYYY-MM-DD"),
      page: String(page),
    });
    if (station) params.set("station", station);
    if (channel) params.set("channel", channel);
    if (mode) params.set("mode", mode);
    if (status) params.set("status", status);
    if (staffUserId) params.set("staff_user_id", staffUserId);
    const result = await api<UsageResponse>(`/api/v1/admin/dify/usage?${params.toString()}`);
    setData(result);
    setError(null);
  }, [channel, mode, page, range, staffUserId, station, status]);

  useEffect(() => {
    let ignore = false;
    setLoading(true);
    load()
      .catch((caught: unknown) => {
        if (ignore) {
          return;
        }
        const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tải được báo cáo Token AI", "无法加载 AI Token 报表"), "");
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
  }, [failAuth, load, tr]);

  const modeLabel = (value: string) => {
    switch (value) {
      case "auto_reply":
        return <Tag color="blue">{tr("AI tự trả lời", "自动回复")}</Tag>;
      case "copilot":
        return <Tag color="purple">{tr("Gợi ý CMS", "客服建议")}</Tag>;
      case "test":
        return <Tag color="cyan">{tr("Thử nghiệm", "测试")}</Tag>;
      default:
        return <Tag>{value}</Tag>;
    }
  };

  const channelLabel = (value: string | null) => {
    switch (value) {
      case "web_chat":
        return "Web Chat";
      case "telegram":
        return "Telegram";
      case "cms_test":
        return tr("Thử nghiệm CMS", "CMS 测试");
      default:
        return value || "—";
    }
  };

  const statusTag = (row: LogRow) => {
    switch (row.status) {
      case "ok":
        return <Tag color="green">{tr("Thành công", "成功")}</Tag>;
      case "handoff":
        return <Tag color="gold">{tr("Chuyển CSKH", "转人工")}</Tag>;
      case "error":
        return (
          <Tooltip title={row.error_detail || row.error_code || ""}>
            <Tag color="red">{tr("Lỗi", "失败")}</Tag>
          </Tooltip>
        );
      default:
        return <Tag>{row.status}</Tag>;
    }
  };

  const summary = data?.summary;
  const currency = summary?.currency || "USD";
  const maxDayTokens = Math.max(1, ...(data?.by_day.map((d) => d.total_tokens) ?? [1]));
  const budgetPct =
    summary && summary.daily_token_limit > 0
      ? Math.min(100, Math.round((summary.today_tokens / summary.daily_token_limit) * 100))
      : 0;

  const dayColumns: TableColumnsType<DayRow> = [
    { title: tr("Ngày", "日期"), dataIndex: "day", width: 120 },
    { title: tr("Lượt gọi", "调用次数"), dataIndex: "calls", width: 100, render: (v: number) => fmtNum(v) },
    { title: tr("Lỗi", "失败"), dataIndex: "error_calls", width: 80, render: (v: number) => (v > 0 ? <Tag color="red">{v}</Tag> : "0") },
    { title: "Input", dataIndex: "prompt_tokens", width: 120, render: (v: number) => fmtNum(v) },
    { title: "Output", dataIndex: "completion_tokens", width: 120, render: (v: number) => fmtNum(v) },
    {
      title: tr("Tổng Token", "总 Token"),
      dataIndex: "total_tokens",
      render: (v: number) => (
        <div className="ai-token-bar">
          <strong>{fmtNum(v)}</strong>
          <div className="ai-token-bar__track">
            <div className="ai-token-bar__fill" style={{ width: `${Math.max(2, Math.round((v / maxDayTokens) * 100))}%` }} />
          </div>
        </div>
      ),
    },
    { title: tr("Chi phí", "费用"), dataIndex: "total_price", width: 130, render: (v: number) => fmtPrice(v, currency) },
  ];

  const stationColumns: TableColumnsType<StationRow> = [
    { title: tr("Hậu đài", "站点"), dataIndex: "station", width: 120 },
    { title: tr("Lượt gọi", "调用次数"), dataIndex: "calls", width: 110, render: fmtNum },
    { title: "Input", dataIndex: "prompt_tokens", width: 130, render: fmtNum },
    { title: "Output", dataIndex: "completion_tokens", width: 130, render: fmtNum },
    { title: tr("Tổng Token", "总 Token"), dataIndex: "total_tokens", width: 140, render: (v: number) => <strong>{fmtNum(v)}</strong> },
    { title: tr("Chi phí", "费用"), dataIndex: "total_price", width: 130, render: (v: number) => fmtPrice(v, currency) },
  ];

  const modeColumns: TableColumnsType<ModeRow> = [
    { title: tr("Chế độ", "模式"), dataIndex: "mode", width: 140, render: modeLabel },
    { title: tr("Lượt gọi", "调用次数"), dataIndex: "calls", width: 100, render: fmtNum },
    { title: "Input", dataIndex: "prompt_tokens", width: 120, render: fmtNum },
    { title: "Output", dataIndex: "completion_tokens", width: 120, render: fmtNum },
    { title: tr("Tổng Token", "总 Token"), dataIndex: "total_tokens", width: 130, render: (v: number) => <strong>{fmtNum(v)}</strong> },
    { title: tr("Chi phí", "费用"), dataIndex: "total_price", width: 130, render: (v: number) => fmtPrice(v, currency) },
  ];

  const channelColumns: TableColumnsType<ChannelRow> = [
    { title: tr("Kênh", "渠道"), dataIndex: "channel", width: 140, render: (v: string) => channelLabel(v) },
    { title: tr("Lượt gọi", "调用次数"), dataIndex: "calls", width: 100, render: fmtNum },
    { title: "Input", dataIndex: "prompt_tokens", width: 120, render: fmtNum },
    { title: "Output", dataIndex: "completion_tokens", width: 120, render: fmtNum },
    { title: tr("Tổng Token", "总 Token"), dataIndex: "total_tokens", width: 130, render: (v: number) => <strong>{fmtNum(v)}</strong> },
    { title: tr("Chi phí", "费用"), dataIndex: "total_price", width: 130, render: (v: number) => fmtPrice(v, currency) },
  ];

  const staffColumns: TableColumnsType<StaffRow> = [
    { title: tr("Nhân viên", "员工"), dataIndex: "staff_name", width: 180 },
    { title: tr("Lượt dùng AI", "使用次数"), dataIndex: "calls", width: 120, render: fmtNum },
    { title: "Input", dataIndex: "prompt_tokens", width: 130, render: fmtNum },
    { title: "Output", dataIndex: "completion_tokens", width: 130, render: fmtNum },
    { title: tr("Tổng Token", "总 Token"), dataIndex: "total_tokens", width: 140, render: (v: number) => <strong>{fmtNum(v)}</strong> },
    { title: tr("Chi phí", "费用"), dataIndex: "total_price", width: 130, render: (v: number) => fmtPrice(v, currency) },
  ];

  const logColumns: TableColumnsType<LogRow> = [
    { title: tr("Thời gian", "时间"), dataIndex: "created_at", width: 150, render: (v: string) => formatStamp(v) },
    { title: tr("Chế độ", "模式"), dataIndex: "mode", width: 120, render: modeLabel },
    { title: tr("Kênh", "渠道"), dataIndex: "channel", width: 110, render: channelLabel },
    { title: tr("Đài", "站点"), dataIndex: "station_code", width: 90, render: (v: string | null) => v || "—" },
    { title: tr("Khách / TK", "客户/账号"), dataIndex: "customer_ref", width: 140, render: (v: string | null) => v || "—" },
    { title: tr("Nhân viên", "员工"), dataIndex: "staff_name", width: 130, render: (v: string | null) => v || "—" },
    { title: "In / Out", width: 130, render: (_v, r) => `${fmtNum(r.prompt_tokens)} / ${fmtNum(r.completion_tokens)}` },
    { title: tr("Tổng Token", "总 Token"), dataIndex: "total_tokens", width: 110, render: (v: number) => <strong>{fmtNum(v)}</strong> },
    { title: tr("Chi phí", "费用"), width: 110, render: (_v, r) => fmtPrice(r.total_price, r.currency) },
    { title: tr("Trễ", "延迟"), dataIndex: "latency_ms", width: 85, render: (v: number) => `${v} ms` },
    { title: "KB", dataIndex: "retriever_count", width: 60 },
    { title: tr("Trạng thái", "状态"), width: 115, render: (_v, r) => statusTag(r) },
  ];

  return (
    <section>
      <div className="page-header">
        <div>
          <Typography.Title level={3} className="page-header__title">
            <ThunderboltOutlined /> {tr("Báo cáo Token & Chi phí AI", "AI Token 与费用报表")}
          </Typography.Title>
          <Typography.Text type="secondary">
            {tr(
              "Đo chính xác prompt_tokens, completion_tokens, tổng token, chi phí và độ trễ từ metadata.usage do Dify (Server 78) trả về. Giờ Việt Nam, tối đa 31 ngày.",
              "精确统计 Dify（78 服务器）返回的 metadata.usage（输入/输出/总 Token、费用与延迟）。越南时间，最多 31 天。",
            )}
          </Typography.Text>
        </div>
        <Space wrap>
          {props.canOpenConfig && props.onOpenConfig ? (
            <Button icon={<SettingOutlined />} onClick={props.onOpenConfig}>
              {tr("Cấu hình AI Dify", "Dify AI 配置")}
            </Button>
          ) : null}
          <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void load()}>
            {tr("Tải lại", "刷新")}
          </Button>
        </Space>
      </div>

      <div className="filter-bar">
        <DatePicker.RangePicker
          value={range}
          allowClear={false}
          onChange={(value) => {
            if (value?.[0] && value[1]) {
              setPage(1);
              setRange([value[0], value[1]]);
            }
          }}
        />
        <Select
          allowClear
          style={{ width: 130 }}
          value={station || undefined}
          placeholder={tr("Mọi đài", "全部站点")}
          options={stations.map((code) => ({ value: code, label: code }))}
          onChange={(v) => {
            setPage(1);
            setStation(v ?? "");
          }}
        />
        <Select
          allowClear
          style={{ width: 150 }}
          value={channel || undefined}
          placeholder={tr("Mọi kênh", "全部渠道")}
          options={[
            { value: "web_chat", label: "Web Chat" },
            { value: "telegram", label: "Telegram" },
            { value: "cms_test", label: tr("Thử nghiệm CMS", "CMS 测试") },
          ]}
          onChange={(v) => {
            setPage(1);
            setChannel(v ?? "");
          }}
        />
        <Select
          allowClear
          style={{ width: 150 }}
          value={mode || undefined}
          placeholder={tr("Mọi chế độ", "全部模式")}
          options={[
            { value: "auto_reply", label: tr("AI tự trả lời", "自动回复") },
            { value: "copilot", label: tr("Gợi ý CMS", "客服建议") },
            { value: "test", label: tr("Thử nghiệm", "测试") },
          ]}
          onChange={(v) => {
            setPage(1);
            setMode(v ?? "");
          }}
        />
        <Select
          allowClear
          style={{ width: 140 }}
          value={status || undefined}
          placeholder={tr("Mọi trạng thái", "全部状态")}
          options={[
            { value: "ok", label: tr("Thành công", "成功") },
            { value: "handoff", label: tr("Chuyển CSKH", "转人工") },
            { value: "error", label: tr("Lỗi", "失败") },
          ]}
          onChange={(v) => {
            setPage(1);
            setStatus(v ?? "");
          }}
        />
        {props.canListStaff ? (
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            style={{ minWidth: 180 }}
            value={staffUserId || undefined}
            placeholder={tr("Mọi nhân viên", "全部员工")}
            options={staffList.map((s) => ({ value: s.id, label: `${s.display_name} (${s.username})` }))}
            onChange={(v) => {
              setPage(1);
              setStaffUserId(v ?? "");
            }}
          />
        ) : null}
      </div>

      {error ? <ErrorAlert error={error} /> : null}

      {summary ? (
        <div className="ai-kpi-grid" style={{ marginBottom: 16 }}>
          <article className="ai-kpi-card">
            <p className="ai-kpi-card__label">{tr("Tổng Token trong kỳ", "区间总 Token")}</p>
            <p className="ai-kpi-card__value">{fmtNum(summary.total_tokens)}</p>
            <p className="ai-kpi-card__sub">
              Input: {fmtNum(summary.prompt_tokens)} · Output: {fmtNum(summary.completion_tokens)}
            </p>
          </article>
          <article className="ai-kpi-card">
            <p className="ai-kpi-card__label">{tr("Chi phí ước tính (Dify)", "预估费用（Dify）")}</p>
            <p className="ai-kpi-card__value">{fmtPrice(summary.total_price, currency)}</p>
            <p className="ai-kpi-card__sub">
              In: {fmtPrice(summary.prompt_price, currency)} · Out: {fmtPrice(summary.completion_price, currency)}
            </p>
          </article>
          <article className="ai-kpi-card">
            <p className="ai-kpi-card__label">{tr("Số lượt gọi AI", "AI 调用次数")}</p>
            <p className="ai-kpi-card__value">{fmtNum(summary.total_calls)}</p>
            <p className="ai-kpi-card__sub">
              {tr(`Thành công: ${fmtNum(summary.success_calls)} · Lỗi: ${fmtNum(summary.error_calls)}`, `成功：${fmtNum(summary.success_calls)} · 失败：${fmtNum(summary.error_calls)}`)}
            </p>
          </article>
          <article className="ai-kpi-card">
            <p className="ai-kpi-card__label">{tr("Trung bình / lượt", "单次平均")}</p>
            <p className="ai-kpi-card__value">{fmtNum(summary.avg_tokens_per_call)} tok</p>
            <p className="ai-kpi-card__sub">
              {tr(`Độ trễ TB: ${fmtNum(summary.avg_latency_ms)} ms`, `平均延迟：${fmtNum(summary.avg_latency_ms)} ms`)}
            </p>
          </article>
          <article className="ai-kpi-card">
            <p className="ai-kpi-card__label">{tr("Hôm nay (giờ VN)", "今日消耗")}</p>
            <p className="ai-kpi-card__value">{fmtNum(summary.today_tokens)}</p>
            <p className="ai-kpi-card__sub">
              {summary.daily_token_limit > 0
                ? tr(`Hạn mức: ${fmtNum(summary.daily_token_limit)} (${budgetPct}%)`, `限额：${fmtNum(summary.daily_token_limit)} (${budgetPct}%)`)
                : tr(`${fmtNum(summary.today_calls)} lượt · ${fmtPrice(summary.today_price, currency)}`, `${fmtNum(summary.today_calls)} 次 · ${fmtPrice(summary.today_price, currency)}`)}
            </p>
            {summary.daily_token_limit > 0 ? (
              <Progress percent={budgetPct} size="small" status={budgetPct >= 95 ? "exception" : "active"} />
            ) : null}
          </article>
        </div>
      ) : null}

      <Tabs
        items={[
          {
            key: "by_day",
            label: tr("Theo ngày", "按日统计"),
            children: (
              <Table
                rowKey="day"
                size="middle"
                loading={loading}
                columns={dayColumns}
                dataSource={data?.by_day ?? []}
                pagination={clientPagination}
                locale={{ emptyText: tr("Chưa có dữ liệu gọi AI trong khoảng này.", "该时间段暂无 AI 调用记录。") }}
              />
            ),
          },
          {
            key: "by_station",
            label: tr("Theo hậu đài", "按站点"),
            children: (
              <Table
                rowKey="station"
                size="middle"
                loading={loading}
                columns={stationColumns}
                dataSource={data?.by_station ?? []}
                pagination={clientPagination}
                locale={{ emptyText: tr("Chưa có dữ liệu.", "暂无数据。") }}
              />
            ),
          },
          {
            key: "by_mode",
            label: tr("Theo chế độ & kênh", "按模式与渠道"),
            children: (
              <div className="ai-form-grid">
                <div>
                  <Typography.Title level={5}>{tr("Theo chế độ sử dụng", "按使用模式")}</Typography.Title>
                  <Table
                    rowKey="mode"
                    size="middle"
                    loading={loading}
                    columns={modeColumns}
                    dataSource={data?.by_mode ?? []}
                    pagination={false}
                    locale={{ emptyText: tr("Chưa có dữ liệu.", "暂无数据。") }}
                  />
                </div>
                <div>
                  <Typography.Title level={5}>{tr("Theo kênh hội thoại", "按渠道")}</Typography.Title>
                  <Table
                    rowKey="channel"
                    size="middle"
                    loading={loading}
                    columns={channelColumns}
                    dataSource={data?.by_channel ?? []}
                    pagination={false}
                    locale={{ emptyText: tr("Chưa có dữ liệu.", "暂无数据。") }}
                  />
                </div>
              </div>
            ),
          },
          {
            key: "by_staff",
            label: tr("Theo nhân viên", "按员工"),
            children: (
              <Table
                rowKey="staff_user_id"
                size="middle"
                loading={loading}
                columns={staffColumns}
                dataSource={data?.by_staff ?? []}
                pagination={clientPagination}
                locale={{ emptyText: tr("Chưa có nhân viên bấm Gợi ý AI hoặc thử nghiệm.", "暂无员工使用 AI 建议或测试。") }}
              />
            ),
          },
          {
            key: "logs",
            label: tr(`Chi tiết lượt gọi (${data?.total ?? 0})`, `调用明细 (${data?.total ?? 0})`),
            children: (
              <>
                <Table
                  rowKey="id"
                  size="middle"
                  loading={loading}
                  columns={logColumns}
                  dataSource={data?.items ?? []}
                  pagination={false}
                  scroll={{ x: 1160 }}
                  locale={{ emptyText: tr("Chưa có lượt gọi AI nào.", "暂无 AI 调用明细。") }}
                />
                <ListPager page={page} total={data?.total ?? 0} disabled={loading} onChange={setPage} />
              </>
            ),
          },
        ]}
      />
    </section>
  );
}
