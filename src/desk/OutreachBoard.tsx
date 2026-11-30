import { Button, DatePicker, Form, Input, Table, Typography } from "antd";
import type { TableColumnsType } from "antd";
import type { Dayjs } from "dayjs";
import dayjs from "dayjs";
import { useCallback, useEffect, useState } from "react";
import { ListPager } from "./pager.tsx";
import { ApiError, api } from "../api.ts";
import { ErrorAlert } from "../ui.tsx";
import { useTr } from "./language.tsx";

type Group = "approached" | "pending" | "no_answer" | "bad_number";

type Item = {
  customer_id: string;
  game_account: string | null;
  site: string | null;
  phone_mask: string;
  group: Group;
  reason: string | null;
};

type Report = {
  day: string;
  from?: string;
  to?: string;
  counts: Record<Group, number>;
  items: Item[];
  truncated: boolean;
  total?: number;
};

type DraftResult = {
  tasks: Array<{ name: string; listed: number }>;
  skipped: number;
  limited: number;
};

const GROUPS: Group[] = ["approached", "pending", "no_answer", "bad_number"];

export function OutreachBoard(props: { canCreate: boolean; onUnauthorized: () => void; onMfaSetup: () => void }) {
  const tr = useTr();
  const [range, setRange] = useState<[Dayjs, Dayjs]>([dayjs(), dayjs()]);
  const [group, setGroup] = useState<Group>("approached");
  const [report, setReport] = useState<Report | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [agentId, setAgentId] = useState("");
  const [dimensionId, setDimensionId] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const labels: Record<Group, string> = {
    approached: tr("Đã tiếp cận", "已接触"),
    pending: tr("Đã gọi và nhắn, chưa chat", "已呼叫发信，未聊天"),
    no_answer: tr("Không nghe máy", "未接听"),
    bad_number: tr("Số sai", "错号"),
  };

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

  const [page, setPage] = useState(1);
  const load = useCallback(
    async (nextFrom: Dayjs, nextTo: Dayjs, nextGroup: Group, nextPage: number) => {
      if (nextTo.startOf("day").diff(nextFrom.startOf("day"), "day") > 30) {
        setReport(null);
        throw new ApiError(400, "validation_error", tr("Khoảng thời gian tối đa 31 ngày.", "时间范围最多 31 天。"), "");
      }
      const params = new URLSearchParams({
        from: nextFrom.format("YYYY-MM-DD"),
        to: nextTo.format("YYYY-MM-DD"),
        group: nextGroup,
        page: String(nextPage),
      });
      const result = await api<Report>(`/api/v1/admin/reports/outreach?${params.toString()}`);
      setReport(result);
      setError(null);
      return result;
    },
    [tr],
  );

  useEffect(() => {
    let ignore = false;
    setLoading(true);
    setPicked([]);
    load(range[0], range[1], group, page)
      .catch((caught: unknown) => {
        if (ignore) {
          return;
        }
        const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tải được thống kê", "无法加载统计"), "");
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
  }, [failAuth, group, load, page, range]);

  function spanFields(): { from: string; to: string; group: Group; customer_ids: string[] } {
    return {
      from: range[0].format("YYYY-MM-DD"),
      to: range[1].format("YYYY-MM-DD"),
      group,
      customer_ids: picked,
    };
  }

  function draftNote(result: DraftResult, kind: "call" | "sms"): string {
    const listed = result.tasks.reduce((sum, task) => sum + task.listed, 0);
    const limitedVi = result.limited > 0 ? " Chỉ lấy 500 hội viên đầu." : "";
    const limitedZh = result.limited > 0 ? " 只取前 500 名会员。" : "";
    const skipVi = result.skipped > 0 ? ` Bỏ qua ${result.skipped} hội viên không đủ điều kiện.` : "";
    const skipZh = result.skipped > 0 ? ` 已跳过 ${result.skipped} 名不符合条件的会员。` : "";
    if (kind === "sms") {
      return tr(
        `Đã tạo ${result.tasks.length} chiến dịch SMS nháp, ${listed} số. Mở Chiến dịch để gửi.${limitedVi}${skipVi}`,
        `已创建 ${result.tasks.length} 个短信草稿，${listed} 个号码。请到活动里发送。${limitedZh}${skipZh}`,
      );
    }
    return tr(
      `Đã tạo ${result.tasks.length} task gọi nháp, ${listed} số. Mở Task gọi nhóm để chạy.${limitedVi}${skipVi}`,
      `已创建 ${result.tasks.length} 个回呼草稿，${listed} 个号码。请到群呼任务里启动。${limitedZh}${skipZh}`,
    );
  }

  async function recall() {
    const agent = agentId.trim();
    const dimension = dimensionId.trim();
    if (!/^\d{1,12}$/.test(agent)) {
      setError(new ApiError(400, "validation_error", tr("Cần mã agent Laaffic.", "请填写 Laaffic 坐席编号。"), ""));
      return;
    }
    if (dimension && !/^\d{1,12}$/.test(dimension)) {
      setError(new ApiError(400, "validation_error", tr("Mã chiều chỉ gồm số.", "维度编号只能是数字。"), ""));
      return;
    }
    setBusy(true);
    setNote(null);
    try {
      const result = await api<DraftResult>("/api/v1/admin/reports/outreach/recall", {
        method: "POST",
        body: {
          ...spanFields(),
          agent_id: agent,
          ...(dimension ? { dimension_id: dimension } : {}),
        },
      });
      setNote(draftNote(result, "call"));
      setError(null);
      setPicked([]);
      await load(range[0], range[1], group, page);
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tạo được task gọi lại", "无法创建回呼任务"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setBusy(false);
    }
  }

  async function sendSms() {
    setBusy(true);
    setNote(null);
    try {
      const result = await api<DraftResult>("/api/v1/admin/reports/outreach/sms", {
        method: "POST",
        body: spanFields(),
      });
      setNote(draftNote(result, "sms"));
      setError(null);
      setPicked([]);
      await load(range[0], range[1], group, page);
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tạo được chiến dịch SMS", "无法创建短信活动"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setBusy(false);
    }
  }

  async function exclude() {
    if (picked.length === 0) {
      setError(new ApiError(400, "validation_error", tr("Chọn số cần loại.", "请选择要排除的号码。"), ""));
      return;
    }
    setBusy(true);
    setNote(null);
    try {
      const result = await api<{ marked: number }>("/api/v1/admin/reports/outreach/bad-numbers", {
        method: "POST",
        body: { from: range[0].format("YYYY-MM-DD"), to: range[1].format("YYYY-MM-DD"), customer_ids: picked },
      });
      setNote(tr(`Đã loại ${result.marked} số khỏi các lần gọi sau.`, `已将 ${result.marked} 个号码排除在后续呼叫之外。`));
      setError(null);
      setPicked([]);
      await load(range[0], range[1], group, page);
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không loại được số", "无法排除号码"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setBusy(false);
    }
  }

  const columns: TableColumnsType<Item> = [
    { title: tr("Tài khoản", "账号"), dataIndex: "game_account", render: (value: string | null) => value || "—" },
    { title: tr("Đài", "站点"), dataIndex: "site", width: 110, render: (value: string | null) => value || "—" },
    { title: tr("Số", "号码"), dataIndex: "phone_mask", width: 140 },
    { title: tr("Nhóm", "分组"), dataIndex: "group", width: 220, render: (value: Group) => labels[value] },
    { title: tr("Ghi chú", "备注"), dataIndex: "reason", render: (value: string | null) => value || "—" },
  ];

  return (
    <section>
      <div className="page-header">
        <div>
          <Typography.Title level={3} className="page-header__title">
            {tr("Tiếp cận trong ngày", "当日接触")}
          </Typography.Title>
          <Typography.Text type="secondary">
            {tr(
              "Chọn một ngày hoặc một khoảng, tối đa 31 ngày. Danh sách đang lọc có thể gọi lại hoặc gửi SMS. Số sai không được gọi hay nhắn.",
              "可选一天或一段日期，最多 31 天。当前筛选名单可回呼或发短信。错号不能呼叫或发信。",
            )}
          </Typography.Text>
        </div>
      </div>
      <div className="filter-bar">
        <div className="filter-bar__fields">
          <DatePicker.RangePicker
            value={range}
            allowClear={false}
            onChange={(value) => {
              const nextFrom = value?.[0];
              const nextTo = value?.[1];
              if (nextFrom && nextTo) {
                setPage(1);
                setRange([nextFrom, nextTo]);
              }
            }}
          />
          {GROUPS.map((item) => (
            <Button key={item} type={group === item ? "primary" : "default"} disabled={busy} onClick={() => { setPage(1); setGroup(item); }}>
              {labels[item]} · {report?.counts?.[item] ?? 0}
            </Button>
          ))}
        </div>
      </div>
      {props.canCreate ? (
        <Form className="filter-bar" layout="inline">
          <div className="filter-bar__fields">
            {group === "bad_number" ? null : (
              <>
                <Form.Item label={tr("Mã agent Laaffic", "Laaffic 坐席编号")} style={{ marginBottom: 0 }}>
                  <Input value={agentId} inputMode="numeric" onChange={(event) => setAgentId(event.target.value)} />
                </Form.Item>
                <Form.Item label={tr("Mã chiều", "维度编号")} style={{ marginBottom: 0 }}>
                  <Input value={dimensionId} inputMode="numeric" onChange={(event) => setDimensionId(event.target.value)} />
                </Form.Item>
                <Button type="primary" disabled={busy || (report?.counts?.[group] ?? 0) === 0} onClick={() => void recall()}>
                  {tr(picked.length > 0 ? "Gọi lại số đã chọn" : "Gọi lại danh sách đã lọc", picked.length > 0 ? "回呼所选号码" : "回呼当前筛选名单")}
                </Button>
                <Button disabled={busy || (report?.counts?.[group] ?? 0) === 0} onClick={() => void sendSms()}>
                  {tr(picked.length > 0 ? "Gửi SMS số đã chọn" : "Gửi SMS danh sách đã lọc", picked.length > 0 ? "给所选号码发短信" : "给当前筛选名单发短信")}
                </Button>
              </>
            )}
            {group === "no_answer" || group === "bad_number" ? (
              <Button disabled={busy || picked.length === 0} onClick={() => void exclude()}>
                {tr("Loại số sai, không gọi lại", "排除错号，不再呼叫")}
              </Button>
            ) : null}
          </div>
        </Form>
      ) : null}
      {note ? <Typography.Paragraph>{note}</Typography.Paragraph> : null}
      {error ? <ErrorAlert error={error} /> : null}
      {report?.truncated ? <Typography.Paragraph type="secondary">{tr("Danh sách trong khoảng này quá dài, chỉ thống kê 2000 hội viên đầu.", "该时间范围内名单过长，只统计前 2000 名会员。")}</Typography.Paragraph> : null}
      <Table
        rowKey="customer_id"
        size="middle"
        loading={loading}
        columns={columns}
        dataSource={report?.items ?? []}
        rowSelection={props.canCreate ? { selectedRowKeys: picked, onChange: (keys) => setPicked(keys.map(String)) } : undefined}
        pagination={false}
        locale={{ emptyText: tr("Không có hội viên trong nhóm này.", "该分组没有会员。") }}
      />
      <ListPager page={page} total={report?.total ?? report?.items?.length ?? 0} disabled={loading} onChange={setPage} />
    </section>
  );
}
