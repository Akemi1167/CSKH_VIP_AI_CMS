import { DownloadOutlined } from "@ant-design/icons";
import { Button, Form, Input, Modal, Table, Tag, Typography } from "antd";
import type { TableColumnsType } from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api, toApiUrl } from "../api.ts";
import { formatStamp } from "../copy.ts";
import { useTr } from "./language.tsx";
import { ListPager, clientPagination } from "./pager.tsx";
import { ErrorAlert } from "../ui.tsx";
import { Flash } from "../toast.tsx";

type StationSms = {
  code: string;
  body: string;
  destination_url: string | null;
};

export function StationSmsBoard(props: { canWrite: boolean; canTest: boolean; canImport: boolean; onUnauthorized: () => void; onMfaSetup: () => void }) {
  const tr = useTr();
  const [items, setItems] = useState<StationSms[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<StationSms | null>(null);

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
    const stations = await api<{ items: { code: string }[] }>("/api/v1/stations");
    const templates = await Promise.all(stations.items.map((station) => api<StationSms>(`/api/v1/stations/${encodeURIComponent(station.code)}/sms`)));
    setItems(templates);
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
        const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tải được mẫu tin", "无法加载短信模板"), "");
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

  const columns: TableColumnsType<StationSms> = [
    { title: tr("Đài", "站点"), dataIndex: "code", width: 120 },
    {
      title: tr("Nội dung", "内容"),
      dataIndex: "body",
      ellipsis: true,
      render: (body: string) => body.trim() || tr("Chưa có", "暂无"),
    },
    {
      title: "",
      width: 90,
      render: (_, row) =>
        props.canWrite ? (
          <Button size="small" onClick={() => setEditing(row)}>
            {tr("Sửa", "编辑")}
          </Button>
        ) : null,
    },
  ];

  return (
    <section>
      <div className="page-header">
        <div>
          <Typography.Title level={3} className="page-header__title">
            {tr("Tin nhắn theo đài", "按站点的短信")}
          </Typography.Title>
          <Typography.Text type="secondary">{tr("Mẫu SMS của từng hậu đài. Chiến dịch để trống nội dung sẽ dùng mẫu của đài đó.", "各站点的短信模板。活动内容留空时会使用该站点的模板。")}</Typography.Text>
        </div>
      </div>
      <BulkSms canSend={props.canTest} canImport={props.canImport} onUnauthorized={props.onUnauthorized} onMfaSetup={props.onMfaSetup} />
      {error ? <ErrorAlert error={error} /> : null}
      <Flash text={notice} />
      <Table rowKey="code" columns={columns} dataSource={items} loading={loading} pagination={clientPagination} />
      {editing ? (
        <EditSms
          template={editing}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setItems((current) => current.map((item) => (item.code === saved.code ? saved : item)));
            setEditing(null);
            setNotice(tr(`Đã lưu mẫu tin của ${saved.code}.`, `已保存 ${saved.code} 的短信模板。`));
          }}
          onUnauthorized={props.onUnauthorized}
          onMfaSetup={props.onMfaSetup}
        />
      ) : null}
    </section>
  );
}

type BulkRow = {
  game_account: string | null;
  phone_mask: string | null;
  outcome: "sent" | "failed";
  reason: string | null;
  created_at?: string;
};

type RosterRow = { line: number; account: string; phone: string; tier: string; site: string };

function BulkSms(props: { canSend: boolean; canImport: boolean; onUnauthorized: () => void; onMfaSetup: () => void }) {
  const tr = useTr();
  const [lines, setLines] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<BulkRow[]>([]);
  const [accountDraft, setAccountDraft] = useState("");
  const [account, setAccount] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const pageRef = useRef(1);
  pageRef.current = page;
  const [readingFile, setReadingFile] = useState(false);

  const failAuth = useCallback(
    (problem: ApiError) => {
      if (problem.status === 401) {
        props.onUnauthorized();
        return true;
      }
      if (problem.code === "mfa_setup_required") {
        props.onMfaSetup();
        return true;
      }
      return false;
    },
    [props.onMfaSetup, props.onUnauthorized],
  );

  const load = useCallback(async () => {
    const params = new URLSearchParams({ page: String(pageRef.current) });
    if (account.trim()) {
      params.set("account", account.trim());
    }
    const result = await api<{ items: BulkRow[]; total?: number }>(`/api/v1/admin/sms/bulk?${params.toString()}`);
    setItems(result.items);
    setTotal(result.total ?? result.items.length);
    setError(null);
  }, [account]);

  useEffect(() => {
    let ignore = false;
    load()
      .catch((caught: unknown) => {
        if (ignore) {
          return;
        }
        const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tải được kết quả gửi", "无法加载发送结果"), "");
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

  async function downloadTemplate() {
    setReadingFile(true);
    setError(null);
    try {
      const response = await fetch(toApiUrl("/api/v1/admin/sms/bulk/template"), {
        credentials: "include",
        headers: { "x-request-id": crypto.randomUUID() },
      });
      if (!response.ok) {
        throw new ApiError(response.status, "download_failed", tr("Không tải được file mẫu", "无法下载模板"), "");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "mau-tin-nhan.xlsx";
      link.click();
      URL.revokeObjectURL(url);
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tải được file mẫu", "无法下载模板"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setReadingFile(false);
    }
  }

  async function readRosterFile(file: File) {
    const name = file.name.toLowerCase();
    if (!name.endsWith(".csv") && !name.endsWith(".xlsx")) {
      setError(new ApiError(400, "validation_error", tr("Chỉ nhận file .csv hoặc .xlsx", "只接受 .csv 或 .xlsx 文件"), ""));
      return;
    }
    if (file.size === 0 || file.size > 1_048_576) {
      setError(new ApiError(400, "validation_error", file.size === 0 ? tr("File trống", "文件为空") : tr("File vượt 1 MB", "文件超过 1 MB"), ""));
      return;
    }
    const form = new FormData();
    form.set("file", file);
    setReadingFile(true);
    setError(null);
    try {
      const result = await api<{ rows: RosterRow[] }>("/api/v1/admin/sms/bulk/file", { method: "POST", body: form });
      setLines(result.rows.map((row) => [row.account, row.phone, row.tier, row.site].join("\t")).join("\n"));
      setNotice(tr(`Đã đọc ${result.rows.length} dòng từ file.`, `已从文件读取 ${result.rows.length} 行。`));
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không đọc được file", "无法读取文件"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setReadingFile(false);
    }
  }

  async function submit() {
    const roster = parseBulkRoster(lines, tr);
    const recipients = lines
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    if (roster.error) {
      setFieldError(roster.error);
      return;
    }
    if (!roster.rows && recipients.length === 0) {
      setFieldError(tr("Cần ít nhất một tài khoản hoặc số điện thoại.", "至少填写一个账号或电话号码。"));
      return;
    }
    if (!roster.rows && recipients.length > 100) {
      setFieldError(tr("Mỗi lần gửi tối đa 100 người.", "每次最多发送 100 人。"));
      return;
    }
    setFieldError(null);
    setError(null);
    setNotice(null);
    setSending(true);
    try {
      const result = await api<{ sent: number; failed: number }>("/api/v1/admin/sms/bulk", {
        method: "POST",
        body: roster.rows ? { rows: roster.rows } : { lines: recipients },
      });
      setLines("");
      setNotice(tr(`Đã gửi ${result.sent}. Thất bại ${result.failed}.`, `已发送 ${result.sent}。失败 ${result.failed}。`));
      await load();
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không gửi được tin hàng loạt", "无法群发短信"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setSending(false);
    }
  }

  const columns: TableColumnsType<BulkRow> = [
    { title: tr("Lúc", "时间"), width: 170, render: (_, row) => (row.created_at ? formatStamp(row.created_at) : "—") },
    { title: tr("Tài khoản", "账号"), width: 160, render: (_, row) => row.game_account || "—" },
    { title: tr("Số", "号码"), dataIndex: "phone_mask", width: 140, render: (value: string | null) => value || "—" },
    {
      title: tr("Kết quả", "结果"),
      width: 130,
      render: (_, row) => (row.outcome === "sent" ? <Tag color="green">{tr("Thành công", "成功")}</Tag> : <Tag color="red">{tr("Thất bại", "失败")}</Tag>),
    },
    { title: tr("Lý do", "原因"), render: (_, row) => bulkReason(row.reason, tr) },
  ];

  return (
    <div className="shift-form" style={{ marginBottom: 16 }}>
      <Typography.Title level={5} style={{ marginTop: 0 }}>
        {tr("Gửi hàng loạt", "群发短信")}
      </Typography.Title>
      <p className="page-note" style={{ marginTop: 0 }}>
        {tr(
          "Nhập file giống danh sách gọi. Nội dung lấy từ mẫu tin của từng đài, giống phần cấu hình phía dưới. Có trong danh sách thì gửi, không cần đồng ý SMS. Đài chưa có mẫu, kho data hoặc đang chặn sẽ hiện thất bại. Số được che.",
          "导入与群呼相同的名单。内容取自各站点短信模板，与下方配置相同。名单中的人会收到短信，无需同意。站点没有模板、在数据集中库或已屏蔽的人会显示失败。号码已掩码。",
        )}
      </p>
      <ErrorAlert error={error} />
      <Flash text={notice} />
      {props.canSend ? (
        <Form layout="vertical" requiredMark={false} onFinish={() => void submit()}>
          <Form.Item label={tr("Người nhận", "接收人")} validateStatus={fieldError ? "error" : ""} help={fieldError || tr("File bốn cột tối đa 500 dòng. Mỗi dòng tài khoản hoặc số thì tối đa 100.", "四列文件最多 500 行。每行一个账号或号码时最多 100 行。")}>
            {props.canImport ? (
              <div className="roster-file" style={{ marginBottom: 8 }}>
                <Button htmlType="button" icon={<DownloadOutlined />} disabled={sending || readingFile} onClick={() => void downloadTemplate()}>
                  {tr("Tải file mẫu", "下载模板")}
                </Button>
                <label className="roster-file__pick">
                  <input
                    type="file"
                    accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    disabled={sending || readingFile}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      if (file) {
                        void readRosterFile(file);
                      }
                    }}
                  />
                  {tr("Nhập file", "导入文件")}
                </label>
              </div>
            ) : null}
            <Input.TextArea rows={5} value={lines} onChange={(event) => setLines(event.target.value)} />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={sending} disabled={lines.trim().length === 0}>
            {tr("Gửi hàng loạt", "群发")}
          </Button>
        </Form>
      ) : null}
      <div className="filter-bar" style={{ marginTop: 16 }}>
        <div className="filter-bar__fields">
          <Input
            allowClear
            placeholder={tr("Tên tài khoản", "账号")}
            value={accountDraft}
            onChange={(event) => setAccountDraft(event.target.value)}
            onPressEnter={() => { setPage(1); setAccount(accountDraft.trim()); }}
            style={{ width: 220 }}
          />
          <Button type="primary" onClick={() => { setPage(1); setAccount(accountDraft.trim()); }}>
            {tr("Tìm", "搜索")}
          </Button>
        </div>
      </div>
      <Table
        style={{ marginTop: 16 }}
        rowKey={(row, index) => `${row.created_at ?? "row"}-${row.game_account ?? ""}-${row.phone_mask ?? ""}-${index ?? 0}`}
        size="small"
        columns={columns}
        dataSource={items}
        loading={loading}
        pagination={false}
        locale={{ emptyText: account.trim() ? tr("Không có tin khớp tài khoản này.", "没有符合该账号的短信。") : tr("Chưa có tin hàng loạt.", "还没有群发记录。") }}
      />
      <ListPager page={page} total={total} disabled={loading} onChange={setPage} />
    </div>
  );
}

function bulkReason(reason: string | null, tr: (vi: string, zh: string) => string): string {
  switch (reason) {
    case "invalid":
      return tr("Không đúng dạng", "格式不正确");
    case "not_found":
      return tr("Không có hội viên này", "没有这个会员");
    case "duplicate":
      return tr("Trùng trong danh sách", "名单中重复");
    case "inactive":
      return tr("Không còn hoạt động", "已停用");
    case "warehouse":
      return tr("Đang ở kho data", "在数据集中库");
    case "blocked":
      return tr("Đang chặn liên hệ", "已屏蔽联系");
    case "no_consent":
      return tr("Chưa đồng ý nhận SMS", "未同意接收短信");
    case "recent":
      return tr("Đã gửi SMS trong 7 ngày", "7 天内已发过短信");
    case "ambiguous":
      return tr("Trùng nhiều hội viên", "匹配到多个会员");
    case "provider_rejected":
      return tr("Nhà mạng từ chối", "运营商拒绝");
    case "unreachable":
      return tr("Không gọi được nhà mạng", "无法连接运营商");
    case "station":
      return tr("Đài không còn mở", "站点未开放");
    case "no_template":
      return tr("Đài chưa có nội dung tin", "站点还没有短信内容");
    case "no_link":
      return tr("Mẫu có {link} nhưng chưa có link đích", "模板含 {link} 但没有目标链接");
    default:
      return "—";
  }
}

function parseBulkRoster(text: string, tr: (vi: string, zh: string) => string): { rows?: RosterRow[]; error?: string } {
  const filled = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (filled.length === 0 || !filled.every((line) => line.includes("\t") || line.includes(",") || line.includes(";"))) {
    return {};
  }
  const rows: RosterRow[] = [];
  for (let index = 0; index < filled.length; index += 1) {
    const raw = filled[index] ?? "";
    const fields = (raw.includes("\t") ? raw.split("\t") : raw.includes(";") ? raw.split(";") : raw.split(",")).map((field) => field.trim());
    if (rows.length === 0 && isRosterHeader(fields)) {
      continue;
    }
    if (fields.length !== 4 || fields.some((field) => field.length === 0)) {
      return { error: tr(`Dòng ${index + 1} cần 4 cột: tài khoản, số điện thoại, cấp VIP, đài`, `第 ${index + 1} 行需要 4 列：账号、电话、VIP 等级、站点`) };
    }
    rows.push({ line: index + 1, account: fields[0] ?? "", phone: fields[1] ?? "", tier: fields[2] ?? "", site: fields[3] ?? "" });
  }
  if (rows.length === 0) {
    return {};
  }
  if (rows.length > 500) {
    return { error: tr("Danh sách tối đa 500 dòng", "名单最多 500 行") };
  }
  return { rows };
}

function isRosterHeader(fields: string[]): boolean {
  const folded = fields.map((field) => field.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase());
  return folded.some((field) => field.includes("tai khoan") || field.includes("account") || field.includes("账号")) && folded.some((field) => field.includes("dien thoai") || field.includes("phone") || field.includes("手机"));
}

function EditSms(props: {
  template: StationSms;
  onClose: () => void;
  onSaved: (template: StationSms) => void;
  onUnauthorized: () => void;
  onMfaSetup: () => void;
}) {
  const tr = useTr();
  const [body, setBody] = useState(props.template.body);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit() {
    const text = body.trim();
    if (text.length === 0) {
      setFieldError(tr("Cần nội dung tin.", "请填写短信内容。"));
      return;
    }
    setFieldError(null);
    setError(null);
    setSaving(true);
    try {
      const saved = await api<StationSms>(`/api/v1/stations/${encodeURIComponent(props.template.code)}/sms`, {
        method: "PUT",
        body: { body: text },
      });
      props.onSaved(saved);
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không lưu được mẫu tin", "无法保存短信模板"), "");
      if (problem.status === 401) {
        props.onUnauthorized();
        return;
      }
      if (problem.code === "mfa_setup_required") {
        props.onMfaSetup();
        return;
      }
      setError(problem);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={tr(`Tin nhắn ${props.template.code}`, `短信 ${props.template.code}`)} open centered width={520} confirmLoading={saving} okText={tr("Lưu", "保存")} cancelText={tr("Đóng", "关闭")} onCancel={props.onClose} onOk={() => void submit()}>
      <ErrorAlert error={error} />
      <Form layout="vertical" requiredMark={false}>
        <Form.Item label={tr("Nội dung", "内容")} validateStatus={fieldError ? "error" : ""} help={fieldError || tr("Viết {account} ở chỗ cần điền tên tài khoản game. Không thấy tài khoản thì chỗ đó để trống.", "在需要填入游戏账号的位置写 {account}。找不到账号则留空。")}>
          <Input.TextArea rows={5} value={body} maxLength={1024} onChange={(event) => setBody(event.target.value)} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
