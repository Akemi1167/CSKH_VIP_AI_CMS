import { Button, InputNumber, Typography } from "antd";
import { useCallback, useEffect, useState } from "react";
import { ApiError, api } from "../api.ts";
import { ErrorAlert } from "../ui.tsx";
import { useTr } from "./language.tsx";

type SpamPolicy = {
  burst_per_second: number;
  sustained_limit: number;
  sustained_window_seconds: number;
  duplicate_limit: number;
  duplicate_window_seconds: number;
  link_limit: number;
  link_window_seconds: number;
  open_limit: number;
  open_window_seconds: number;
  image_limit: number;
  image_window_seconds: number;
};

const EMPTY: SpamPolicy = {
  burst_per_second: 10,
  sustained_limit: 20,
  sustained_window_seconds: 10,
  duplicate_limit: 3,
  duplicate_window_seconds: 600,
  link_limit: 3,
  link_window_seconds: 600,
  open_limit: 30,
  open_window_seconds: 600,
  image_limit: 20,
  image_window_seconds: 600,
};

type Field = {
  key: keyof SpamPolicy;
  vi: string;
  zh: string;
  min: number;
  max: number;
  unitVi: string;
  unitZh: string;
};

const FIELDS: Field[] = [
  { key: "burst_per_second", vi: "Tin mỗi giây", zh: "每秒消息数", min: 1, max: 60, unitVi: "tin", unitZh: "条" },
  { key: "sustained_limit", vi: "Tin trong cửa sổ dày", zh: "密集窗口消息数", min: 1, max: 300, unitVi: "tin", unitZh: "条" },
  { key: "sustained_window_seconds", vi: "Cửa sổ tin dày", zh: "密集窗口", min: 2, max: 120, unitVi: "giây", unitZh: "秒" },
  { key: "duplicate_limit", vi: "Cùng một câu", zh: "相同内容次数", min: 0, max: 30, unitVi: "lần", unitZh: "次" },
  { key: "duplicate_window_seconds", vi: "Cửa sổ câu lặp", zh: "重复内容窗口", min: 60, max: 3600, unitVi: "giây", unitZh: "秒" },
  { key: "link_limit", vi: "Tin có link", zh: "含链接消息数", min: 0, max: 30, unitVi: "tin", unitZh: "条" },
  { key: "link_window_seconds", vi: "Cửa sổ link", zh: "链接窗口", min: 60, max: 3600, unitVi: "giây", unitZh: "秒" },
  { key: "open_limit", vi: "Lần mở chat theo IP", zh: "每个 IP 打开次数", min: 1, max: 200, unitVi: "lần", unitZh: "次" },
  { key: "open_window_seconds", vi: "Cửa sổ mở chat", zh: "打开聊天窗口", min: 60, max: 3600, unitVi: "giây", unitZh: "秒" },
  { key: "image_limit", vi: "Ảnh mỗi hội thoại", zh: "每个会话图片数", min: 1, max: 100, unitVi: "ảnh", unitZh: "张" },
  { key: "image_window_seconds", vi: "Cửa sổ gửi ảnh", zh: "发送图片窗口", min: 60, max: 3600, unitVi: "giây", unitZh: "秒" },
];

export function SpamBoard(props: { canWrite: boolean; onUnauthorized: () => void; onMfaSetup: () => void }) {
  const tr = useTr();
  const [policy, setPolicy] = useState<SpamPolicy>(EMPTY);
  const [baseline, setBaseline] = useState<SpamPolicy>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const dirty = JSON.stringify(policy) !== JSON.stringify(baseline);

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
    const result = await api<SpamPolicy>("/api/v1/admin/chat-spam");
    const next = pick(result);
    setPolicy(next);
    setBaseline(next);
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
        const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tải được cấu hình chặn spam", "无法加载垃圾消息拦截设置"), "");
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

  async function save() {
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      const result = await api<SpamPolicy>("/api/v1/admin/chat-spam", { method: "PUT", body: policy });
      const next = pick(result);
      setPolicy(next);
      setBaseline(next);
      setNotice(tr("Đã lưu. Giới hạn mới áp dụng cho tin web và Telegram ngay.", "已保存。新限制立即作用于网页和 Telegram 消息。"));
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không lưu được cấu hình chặn spam", "无法保存垃圾消息拦截设置"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <Typography.Title level={3} className="page-header__title">
            {tr("Chặn spam", "拦截垃圾消息")}
          </Typography.Title>
          <Typography.Text type="secondary">
            {tr(
              "Giới hạn tin gửi dày, câu giống nhau và tin có link trên web lẫn Telegram. Lần mở chat và số ảnh chỉ áp dụng cho chat web. Nhập 0 ở câu lặp hoặc link để tắt luật đó. IP không bị chặn vẫn bỏ qua các giới hạn web.",
              "限制网页和 Telegram 的密集消息、重复内容和含链接消息。打开次数和图片数量只作用于网页聊天。重复内容或链接填 0 即关闭该规则。不受限制的 IP 仍跳过网页限制。",
            )}
          </Typography.Text>
        </div>
        {props.canWrite ? (
          <Button type="primary" loading={saving} disabled={!dirty || loading} onClick={() => void save()}>
            {tr("Lưu", "保存")}
          </Button>
        ) : null}
      </div>
      {error ? <ErrorAlert error={error} /> : null}
      {notice ? <Typography.Paragraph>{notice}</Typography.Paragraph> : null}
      <div className="spam-fields">
        {FIELDS.map((field) => (
          <label key={field.key}>
            <span>{tr(field.vi, field.zh)}</span>
            <InputNumber
              min={field.min}
              max={field.max}
              precision={0}
              value={policy[field.key]}
              disabled={!props.canWrite || loading}
              addonAfter={tr(field.unitVi, field.unitZh)}
              onChange={(value) => {
                setNotice(null);
                setPolicy((current) => ({ ...current, [field.key]: typeof value === "number" ? value : field.min }));
              }}
            />
          </label>
        ))}
      </div>
    </section>
  );
}

function pick(value: SpamPolicy): SpamPolicy {
  return {
    burst_per_second: value.burst_per_second,
    sustained_limit: value.sustained_limit,
    sustained_window_seconds: value.sustained_window_seconds,
    duplicate_limit: value.duplicate_limit,
    duplicate_window_seconds: value.duplicate_window_seconds,
    link_limit: value.link_limit,
    link_window_seconds: value.link_window_seconds,
    open_limit: value.open_limit,
    open_window_seconds: value.open_window_seconds,
    image_limit: value.image_limit,
    image_window_seconds: value.image_window_seconds,
  };
}
