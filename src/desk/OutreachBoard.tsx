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
  counts: Record<Group, number>;
  items: Item[];
  truncated: boolean;
  total?: number;
};

const GROUPS: Group[] = ["approached", "pending", "no_answer", "bad_number"];

export function OutreachBoard(props: { canCreate: boolean; onUnauthorized: () => void; onMfaSetup: () => void }) {
  const tr = useTr();
  const [day, setDay] = useState<Dayjs>(dayjs());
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
    async (nextDay: Dayjs, nextGroup: Group, nextPage: number) => {
      const result = await api<Report & { total?: number }>(`/api/v1/admin/reports/outreach?day=${nextDay.format("YYYY-MM-DD")}&group=${nextGroup}&page=${nextPage}`);
      setReport(result);
      setError(null);
      return result;
    },
    [],
  );

  useEffect(() => {
    let ignore = false;
    setLoading(true);
    setPicked([]);
    load(day, group, page)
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
  }, [day, failAuth, group, load, page]);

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
      const result = await api<{ tasks: Array<{ name: string; listed: number }> }>("/api/v1/admin/reports/outreach/recall", {
        method: "POST",
        body: {
          day: day.format("YYYY-MM-DD"),
          customer_ids: picked,
          agent_id: agent,
          ...(dimension ? { dimension_id: dimension } : {}),
        },
      });
      const listed = result.tasks.reduce((sum, task) => sum + task.listed, 0);
      setNote(tr(`Đã tạo ${result.tasks.length} task nháp, ${listed} số. Mở Task gọi nhóm để chạy.`, `已创建 ${result.tasks.length} 个草稿任务，${listed} 个号码。请到群呼任务里启动。`));
      setError(null);
      setPicked([]);
      await load(day, group, page);
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tạo được task gọi lại", "无法创建回呼任务"), "");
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
        body: { day: day.format("YYYY-MM-DD"), customer_ids: picked },
      });
      setNote(tr(`Đã loại ${result.marked} số khỏi các lần gọi sau.`, `已将 ${result.marked} 个号码排除在后续呼叫之外。`));
      setError(null);
      setPicked([]);
      await load(day, group, page);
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
              "Đã tiếp cận là đã có tin nhân viên chat với khách. Chưa tiếp cận là đã nối máy và đã gửi tin nhưng chưa chat. Số không nghe máy đưa vào task gọi lại. Số sai sẽ không bị gọi nữa.",
              "已接触表示客服已与客户聊天。未接触表示已接通并已发短信，但还没有聊天。未接听号码可建回呼任务。错号不再呼叫。",
            )}
          </Typography.Text>
        </div>
      </div>
      <div className="filter-bar">
        <div className="filter-bar__fields">
          <DatePicker value={day} allowClear={false} onChange={(value) => { if (value) { setPage(1); setDay(value); } }} />
          {GROUPS.map((item) => (
            <Button key={item} type={group === item ? "primary" : "default"} disabled={busy} onClick={() => { setPage(1); setGroup(item); }}>
              {labels[item]} · {report?.counts[item] ?? 0}
            </Button>
          ))}
        </div>
      </div>
      {props.canCreate && (group === "no_answer" || group === "bad_number") ? (
        <Form className="filter-bar" layout="inline">
          <div className="filter-bar__fields">
            {group === "no_answer" ? (
              <>
                <Form.Item label={tr("Mã agent Laaffic", "Laaffic 坐席编号")} style={{ marginBottom: 0 }}>
                  <Input value={agentId} inputMode="numeric" onChange={(event) => setAgentId(event.target.value)} />
                </Form.Item>
                <Form.Item label={tr("Mã chiều", "维度编号")} style={{ marginBottom: 0 }}>
                  <Input value={dimensionId} inputMode="numeric" onChange={(event) => setDimensionId(event.target.value)} />
                </Form.Item>
                <Button type="primary" disabled={busy || (report?.counts.no_answer ?? 0) === 0} onClick={() => void recall()}>
                  {tr(picked.length > 0 ? "Gọi lại số đã chọn" : "Gọi lại tất cả số không nghe", picked.length > 0 ? "回呼所选号码" : "回呼全部未接听")}
                </Button>
              </>
            ) : null}
            <Button disabled={busy || picked.length === 0} onClick={() => void exclude()}>
              {tr("Loại số sai, không gọi lại", "排除错号，不再呼叫")}
            </Button>
          </div>
        </Form>
      ) : null}
      {note ? <Typography.Paragraph>{note}</Typography.Paragraph> : null}
      {error ? <ErrorAlert error={error} /> : null}
      {report?.truncated ? <Typography.Paragraph type="secondary">{tr("Danh sách trong ngày quá dài, chỉ thống kê 2000 hội viên đầu.", "当天名单过长，只统计前 2000 名会员。")}</Typography.Paragraph> : null}
      <Table
        rowKey="customer_id"
        size="middle"
        loading={loading}
        columns={columns}
        dataSource={report?.items ?? []}
        rowSelection={group === "no_answer" || group === "bad_number" ? { selectedRowKeys: picked, onChange: (keys) => setPicked(keys.map(String)) } : undefined}
        pagination={false}
        locale={{ emptyText: tr("Không có hội viên trong nhóm này.", "该分组没有会员。") }}
      />
      <ListPager page={page} total={report?.total ?? report?.items.length ?? 0} disabled={loading} onChange={setPage} />
    </section>
  );
}
