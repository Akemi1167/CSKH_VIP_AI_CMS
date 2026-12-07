import { DownloadOutlined } from "@ant-design/icons";
import { Button, DatePicker, Input, Select, Table, Typography } from "antd";
import type { TableColumnsType } from "antd";
import type { Dayjs } from "dayjs";
import dayjs from "dayjs";
import { useCallback, useEffect, useState } from "react";
import { ApiError, api } from "../api.ts";
import { careChoices, careLabelName, formatStamp, statusLabel } from "../copy.ts";
import { ErrorAlert } from "../ui.tsx";
import { clientPagination } from "./pager.tsx";
import { useTr } from "./language.tsx";
import { formatPoints } from "./PromotionButton.tsx";

type Member = {
  user_id: string;
  display_name: string;
  username: string;
  status: string;
  touched: number;
  touches: number;
  waiting: number;
  supporting: number;
  callbacks: number;
  success: number;
  promoted: number;
  refused: number;
  silent: number;
  dnc: number;
};

type Line = {
  id: string;
  created_at: string;
  customer_ref: string;
  game_account: string | null;
  site: string | null;
  label: string;
  note: string;
  points: number | null;
  actor_name: string;
};

type Report = {
  from: string;
  to: string;
  members: Member[];
  lines: Line[];
  truncated: boolean;
  promotions: Line[];
  promotion_truncated: boolean;
};

const COUNT_KEYS = ["touched", "touches", "waiting", "supporting", "callbacks", "success", "promoted", "refused", "silent", "dnc"] as const;

export function MemberWorkBoard(props: { onUnauthorized: () => void; onMfaSetup: () => void }) {
  const tr = useTr();
  const [range, setRange] = useState<[Dayjs, Dayjs]>([dayjs().subtract(6, "day"), dayjs()]);
  const [siteDraft, setSiteDraft] = useState("");
  const [site, setSite] = useState("");
  const [labelFilter, setLabelFilter] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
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

  const load = useCallback(async (next: [Dayjs, Dayjs], userId: string | null, nextSite: string, nextLabel: string) => {
    const params = new URLSearchParams({
      from: next[0].format("YYYY-MM-DD"),
      to: next[1].format("YYYY-MM-DD"),
    });
    if (userId) {
      params.set("user_id", userId);
    }
    if (nextSite) {
      params.set("site", nextSite);
    }
    if (userId && nextLabel) {
      params.set("label", nextLabel);
    }
    const result = await api<Report>(`/api/v1/admin/reports/staff-work?${params.toString()}`);
    setReport(result);
    setError(null);
    if (userId && !result.members.some((member) => member.user_id === userId)) {
      setSelectedId(null);
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    setLoading(true);
    load(range, selectedId, site, labelFilter)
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
  }, [failAuth, labelFilter, load, range, selectedId, site]);

  const count = (title: string, key: (typeof COUNT_KEYS)[number], width: number): TableColumnsType<Member>[number] => ({
    title,
    dataIndex: key,
    width,
    align: "right",
  });

  const columns: TableColumnsType<Member> = [
    {
      title: tr("Thành viên", "成员"),
      dataIndex: "display_name",
      width: 180,
      fixed: "left",
      render: (value: string, row) => value || row.username,
    },
    { title: tr("Trạng thái", "状态"), dataIndex: "status", width: 110, render: (value: string) => statusLabel(value) },
    count(tr("Đã liên hệ", "已联系"), "touched", 110),
    count(tr("Lần chạm", "触达次数"), "touches", 110),
    count(tr("Chờ phản hồi", "等待回复"), "waiting", 120),
    count(tr("Đang hỗ trợ", "正在处理"), "supporting", 120),
    count(tr("Hẹn", "预约"), "callbacks", 80),
    count(tr("Thành công", "成功"), "success", 100),
    count(tr("Đã nhận KM", "已领优惠"), "promoted", 120),
    count(tr("Từ chối", "拒绝"), "refused", 90),
    count(tr("Không phản hồi", "无回复"), "silent", 130),
    count(tr("Không liên hệ", "不再联系"), "dnc", 120),
  ];

  const lines: TableColumnsType<Line> = [
    { title: tr("Lúc", "时间"), dataIndex: "created_at", width: 170, render: (value: string) => formatStamp(value) },
    { title: tr("Tài khoản", "账号"), width: 160, ellipsis: true, render: (_, row) => row.game_account || row.customer_ref },
    { title: tr("Đài", "站点"), dataIndex: "site", width: 90, render: (value: string | null) => value || "—" },
    { title: tr("Nhãn", "标签"), dataIndex: "label", width: 170, render: (value: string) => careLabelName(value) },
    { title: tr("Điểm", "点数"), dataIndex: "points", width: 110, align: "right", render: (value: number | null) => (value ? formatPoints(value) : "—") },
    { title: tr("Ghi chú", "备注"), dataIndex: "note", ellipsis: true, render: (value: string) => value || "—" },
  ];

  const promotionColumns: TableColumnsType<Line> = [
    { title: tr("Lúc", "时间"), dataIndex: "created_at", width: 170, render: (value: string) => formatStamp(value) },
    { title: tr("Tài khoản", "账号"), width: 160, ellipsis: true, render: (_, row) => row.game_account || row.customer_ref },
    { title: tr("Đài", "站点"), dataIndex: "site", width: 90, render: (value: string | null) => value || "—" },
    { title: tr("Người gắn", "标记人"), dataIndex: "actor_name", width: 160, ellipsis: true },
    { title: tr("Điểm", "点数"), dataIndex: "points", width: 110, align: "right", render: (value: number | null) => (value ? formatPoints(value) : "—") },
    { title: tr("Ghi chú", "备注"), dataIndex: "note", ellipsis: true, render: (value: string) => value || "—" },
  ];

  const selected = report?.members.find((member) => member.user_id === selectedId) ?? null;
  const totals = COUNT_KEYS.map((key) => (report?.members ?? []).reduce((sum, member) => sum + member[key], 0));
  const labelOptions = [{ value: "", label: tr("Mọi nhãn", "全部标签") }, ...careChoices().map((item) => ({ value: item.value, label: item.label }))];

  function applySite() {
    setSite(siteDraft.trim().toUpperCase());
  }

  async function download(kind: "promotion" | "labels") {
    setExporting(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        from: range[0].format("YYYY-MM-DD"),
        to: range[1].format("YYYY-MM-DD"),
        limit: "5000",
      });
      if (site) {
        params.set("site", site);
      }
      if (kind === "promotion") {
        params.set("label", "da_nhan_khuyen_mai");
      } else if (selectedId) {
        params.set("user_id", selectedId);
        if (labelFilter) {
          params.set("label", labelFilter);
        }
      }
      const result = await api<Report>(`/api/v1/admin/reports/staff-work?${params.toString()}`);
      const rows = result.lines;
      saveCsv(
        kind === "promotion" ? "khach-da-nhan-khuyen-mai.csv" : "nhan-cham-soc.csv",
        [
          [tr("Lúc", "时间"), tr("Tài khoản", "账号"), tr("Đài", "站点"), tr("Người gắn", "标记人"), tr("Nhãn", "标签"), tr("Điểm", "点数"), tr("Ghi chú", "备注")],
          ...rows.map((row) => [formatStamp(row.created_at), row.game_account || row.customer_ref, row.site || "", row.actor_name, careLabelName(row.label), row.points ? formatPoints(row.points) : "", row.note]),
        ],
      );
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tải được file", "无法下载文件"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setExporting(false);
    }
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <Typography.Title level={3} className="page-header__title">
            {tr("Công việc thành viên", "成员工作")}
          </Typography.Title>
          <Typography.Text type="secondary">
            {tr("Nhãn chăm sóc từng nhân viên trong khoảng ngày, theo giờ Việt Nam. Tối đa 31 ngày.", "按越南时间统计每位客服在日期范围内的关怀标签。最多 31 天。")}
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
          <Input
            value={siteDraft}
            maxLength={16}
            placeholder={tr("Đài", "站点")}
            style={{ width: 120 }}
            onChange={(event) => setSiteDraft(event.target.value.toUpperCase())}
            onPressEnter={applySite}
          />
          <Button
            loading={loading}
            onClick={() => {
              const nextSite = siteDraft.trim().toUpperCase();
              setSite(nextSite);
              void load(range, selectedId, nextSite, labelFilter).catch((caught: unknown) => {
                const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tải được báo cáo", "无法加载报表"), "");
                if (!failAuth(problem)) {
                  setError(problem);
                }
              });
            }}
          >
            {tr("Tải lại", "刷新")}
          </Button>
        </div>
      </div>
      {error ? <ErrorAlert error={error} /> : null}
      <Table
        className="staff-table"
        rowKey="user_id"
        size="middle"
        loading={loading && !report}
        columns={columns}
        dataSource={report?.members ?? []}
        pagination={clientPagination}
        scroll={{ x: 1420 }}
        rowClassName={(row) => (row.user_id === selectedId ? "work-row is-on" : "work-row")}
        onRow={(row) => ({ onClick: () => setSelectedId(row.user_id === selectedId ? null : row.user_id) })}
        locale={{ emptyText: tr("Không có thành viên trong khoảng này.", "这个范围内没有成员。") }}
        summary={() =>
          report && report.members.length > 0 ? (
            <Table.Summary.Row>
              <Table.Summary.Cell index={0}>{tr("Tổng", "合计")}</Table.Summary.Cell>
              <Table.Summary.Cell index={1} />
              {totals.map((value, index) => (
                <Table.Summary.Cell key={COUNT_KEYS[index]} index={index + 2} align="right">
                  {value}
                </Table.Summary.Cell>
              ))}
            </Table.Summary.Row>
          ) : null
        }
      />
      <div className="work-detail">
        <div className="page-header">
          <Typography.Title level={5}>{tr("Khách đã nhận khuyến mãi", "已领优惠的会员")}</Typography.Title>
          <Button icon={<DownloadOutlined />} loading={exporting} onClick={() => void download("promotion")}>
            {tr("Tải về", "下载")}
          </Button>
        </div>
        {report?.promotion_truncated ? <p className="page-note">{tr("Chỉ hiện 200 khách mới nhất. Tải về để lấy đủ, tối đa 5000 dòng.", "只显示最新 200 名会员。下载可获取更多，最多 5000 行。")}</p> : null}
        <Table
          rowKey="id"
          size="middle"
          loading={loading && !report}
          columns={promotionColumns}
          dataSource={report?.promotions ?? []}
          pagination={clientPagination}
          locale={{ emptyText: tr("Chưa có khách nhận khuyến mãi trong khoảng này.", "这个范围内还没有已领优惠的会员。") }}
        />
      </div>
      {selected ? (
        <div className="work-detail">
          <div className="page-header">
            <Typography.Title level={5}>{selected.display_name || selected.username}</Typography.Title>
            <Button icon={<DownloadOutlined />} loading={exporting} onClick={() => void download("labels")}>
              {tr("Tải về", "下载")}
            </Button>
          </div>
          <div className="filter-bar">
            <Select
              value={labelFilter}
              options={labelOptions}
              style={{ minWidth: 220 }}
              onChange={(value: string) => setLabelFilter(value)}
            />
          </div>
          <p className="page-note">{tr("Chọn Thành công để xem nhãn đã cộng khuyến mãi, hoặc Đã nhận khuyến mãi, rồi tải về.", "选择成功可查看已计入优惠的标签，或选择已领优惠，然后下载。")}</p>
          {report?.truncated ? <p className="page-note">{tr("Chỉ hiện 200 việc mới nhất. Tải về để lấy đủ, tối đa 5000 dòng.", "只显示最新 200 条。下载可获取更多，最多 5000 行。")}</p> : null}
          <Table
            rowKey="id"
            size="middle"
            loading={loading}
            columns={lines}
            dataSource={report?.lines ?? []}
            pagination={clientPagination}
            locale={{ emptyText: tr("Thành viên này chưa ghi việc trong khoảng đã chọn.", "该成员在所选范围内没有记录。") }}
          />
        </div>
      ) : (
        <p className="page-note">{tr("Chọn một thành viên để lọc nhãn đã gắn và tải về.", "选择一名成员以筛选已标记的标签并下载。")}</p>
      )}
    </section>
  );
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
