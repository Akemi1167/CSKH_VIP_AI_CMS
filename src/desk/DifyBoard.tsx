import {
  ApiOutlined,
  CloudUploadOutlined,
  CopyOutlined,
  DownloadOutlined,
  ReloadOutlined,
  RobotOutlined,
  SendOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Button,
  Checkbox,
  Divider,
  Form,
  Input,
  InputNumber,
  Popconfirm,
  Progress,
  Select,
  Space,
  Switch,
  Tabs,
  Tag,
  Typography,
} from "antd";
import { useCallback, useEffect, useState } from "react";
import { ApiError, api, toApiUrl } from "../api.ts";
import { formatStamp } from "../copy.ts";
import { Flash, toastFail, toastOk } from "../toast.tsx";
import { ErrorAlert } from "../ui.tsx";
import { useTr } from "./language.tsx";

type DifyConfig = {
  configured: boolean;
  base_url: string;
  has_app_key: boolean;
  has_dataset_key: boolean;
  dataset_id: string | null;
  dataset_document_id: string | null;
  enabled: boolean;
  auto_reply_enabled: boolean;
  auto_reply_channels: string[];
  auto_reply_stations: string[];
  copilot_enabled: boolean;
  handoff_keywords: string[];
  max_auto_replies: number;
  daily_token_limit: number;
  timeout_ms: number;
  knowledge_synced_at: string | null;
  updated_at: string | null;
  today_tokens: number;
  today_calls: number;
  today_price: number;
};

type DifyKnowledge = {
  system_prompt: string;
  knowledge_content: string;
  is_default_prompt: boolean;
  is_default_knowledge: boolean;
  dataset_id: string | null;
  dataset_document_id: string | null;
  has_dataset_key: boolean;
  knowledge_synced_at: string | null;
};

type DatasetItem = {
  id: string;
  name: string;
  document_count: number;
  word_count: number;
  indexing_technique: string | null;
};

type TestUsage = {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  total_price: number;
  currency: string;
  retriever_count: number;
};

type TestTurn = {
  id: string;
  query: string;
  answer: string;
  usage: TestUsage;
  latency_ms: number;
};

export function DifyBoard(props: {
  canWrite: boolean;
  onOpenUsage?: () => void;
  onUnauthorized: () => void;
  onMfaSetup: () => void;
}) {
  const tr = useTr();
  const [config, setConfig] = useState<DifyConfig | null>(null);
  const [stations, setStations] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Connection & mode fields
  const [baseUrl, setBaseUrl] = useState("");
  const [appApiKey, setAppApiKey] = useState("");
  const [datasetApiKey, setDatasetApiKey] = useState("");
  const [datasetId, setDatasetId] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [autoReplyEnabled, setAutoReplyEnabled] = useState(false);
  const [channels, setChannels] = useState<string[]>(["web_chat", "telegram"]);
  const [selectedStations, setSelectedStations] = useState<string[]>([]);
  const [copilotEnabled, setCopilotEnabled] = useState(true);
  const [handoffKeywords, setHandoffKeywords] = useState<string[]>([]);
  const [maxAutoReplies, setMaxAutoReplies] = useState<number>(10);
  const [dailyTokenLimit, setDailyTokenLimit] = useState<number>(0);
  const [timeoutMs, setTimeoutMs] = useState<number>(25000);

  // Knowledge fields
  const [knowledge, setKnowledge] = useState<DifyKnowledge | null>(null);
  const [systemPrompt, setSystemPrompt] = useState("");
  const [knowledgeContent, setKnowledgeContent] = useState("");
  const [savingKnowledge, setSavingKnowledge] = useState(false);
  const [syncingKnowledge, setSyncingKnowledge] = useState(false);
  const [loadingDatasets, setLoadingDatasets] = useState(false);
  const [datasets, setDatasets] = useState<DatasetItem[]>([]);

  // Live test sandbox
  const [testStation, setTestStation] = useState<string>("");
  const [testConvId, setTestConvId] = useState<string>("");
  const [testQuery, setTestQuery] = useState("");
  const [sendingTest, setSendingTest] = useState(false);
  const [testTurns, setTestTurns] = useState<TestTurn[]>([]);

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

  const applyConfig = useCallback((data: DifyConfig) => {
    setConfig(data);
    setBaseUrl(data.base_url);
    setDatasetId(data.dataset_id ?? "");
    setEnabled(data.enabled);
    setAutoReplyEnabled(data.auto_reply_enabled);
    setChannels(data.auto_reply_channels);
    setSelectedStations(data.auto_reply_stations);
    setCopilotEnabled(data.copilot_enabled);
    setHandoffKeywords(data.handoff_keywords);
    setMaxAutoReplies(data.max_auto_replies);
    setDailyTokenLimit(data.daily_token_limit);
    setTimeoutMs(data.timeout_ms);
  }, []);

  const loadAll = useCallback(async () => {
    const [cfg, kb, st] = await Promise.all([
      api<DifyConfig>("/api/v1/admin/dify"),
      api<DifyKnowledge>("/api/v1/admin/dify/knowledge"),
      api<{ items: { code: string }[] }>("/api/v1/stations").catch(() => ({ items: [] })),
    ]);
    applyConfig(cfg);
    setKnowledge(kb);
    setSystemPrompt(kb.system_prompt);
    setKnowledgeContent(kb.knowledge_content);
    setStations(st.items.map((item) => item.code));
    setError(null);
  }, [applyConfig]);

  useEffect(() => {
    let ignore = false;
    setLoading(true);
    loadAll()
      .catch((caught: unknown) => {
        if (ignore) {
          return;
        }
        const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tải được cấu hình AI Dify", "无法加载 Dify AI 配置"), "");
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
  }, [failAuth, loadAll, tr]);

  async function saveConfig() {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await api<DifyConfig>("/api/v1/admin/dify", {
        method: "PUT",
        body: {
          base_url: baseUrl.trim(),
          ...(appApiKey.trim() ? { app_api_key: appApiKey.trim() } : {}),
          ...(datasetApiKey.trim() ? { dataset_api_key: datasetApiKey.trim() } : {}),
          dataset_id: datasetId.trim() || null,
          enabled,
          auto_reply_enabled: autoReplyEnabled,
          auto_reply_channels: channels,
          auto_reply_stations: selectedStations,
          copilot_enabled: copilotEnabled,
          handoff_keywords: handoffKeywords,
          max_auto_replies: maxAutoReplies,
          daily_token_limit: dailyTokenLimit,
          timeout_ms: timeoutMs,
        },
      });
      applyConfig(saved);
      setAppApiKey("");
      setDatasetApiKey("");
      const msg = tr("Đã lưu cấu hình AI Dify.", "已保存 Dify AI 配置。");
      setNotice(msg);
      toastOk(msg);
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không lưu được cấu hình Dify", "无法保存 Dify 配置"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setSaving(false);
    }
  }

  async function testConnection() {
    setTesting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api<{ ok: true; app: { name: string; mode?: string }; base_url: string; latency_ms: number }>("/api/v1/admin/dify/test", {
        method: "POST",
        body: {
          ...(baseUrl.trim() ? { base_url: baseUrl.trim() } : {}),
          ...(appApiKey.trim() ? { app_api_key: appApiKey.trim() } : {}),
        },
      });
      const msg = tr(
        `Kết nối Dify thành công: "${res.app.name}" (${res.base_url}) · ${res.latency_ms} ms.`,
        `Dify 连接成功：“${res.app.name}” (${res.base_url}) · ${res.latency_ms} ms。`,
      );
      setNotice(msg);
      toastOk(msg);
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Kết nối Dify thất bại", "Dify 连接失败"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setTesting(false);
    }
  }

  async function fetchDatasets() {
    setLoadingDatasets(true);
    setError(null);
    try {
      const res = await api<{ items: DatasetItem[] }>("/api/v1/admin/dify/datasets", {
        method: "POST",
        body: {
          ...(baseUrl.trim() ? { base_url: baseUrl.trim() } : {}),
          ...(datasetApiKey.trim() ? { dataset_api_key: datasetApiKey.trim() } : {}),
        },
      });
      setDatasets(res.items);
      if (res.items.length === 0) {
        toastFail(tr("Chưa thấy Kho kiến thức nào trên Dify.", "Dify 上尚未找到知识库。"));
      } else {
        toastOk(tr(`Đã tải ${res.items.length} kho kiến thức từ Dify.`, `已从 Dify 加载 ${res.items.length} 个知识库。`));
      }
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tải được danh sách kho Dify", "无法加载 Dify 知识库列表"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setLoadingDatasets(false);
    }
  }

  async function saveKnowledge(resetDefault = false) {
    setSavingKnowledge(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await api<DifyKnowledge>("/api/v1/admin/dify/knowledge", {
        method: "PUT",
        body: resetDefault
          ? { reset_default: true }
          : { system_prompt: systemPrompt, knowledge_content: knowledgeContent },
      });
      setKnowledge(saved);
      setSystemPrompt(saved.system_prompt);
      setKnowledgeContent(saved.knowledge_content);
      const msg = resetDefault
        ? tr("Đã khôi phục mẫu kiến thức CSKH VIP chuẩn.", "已恢复默认 CSKH VIP 知识库模板。")
        : tr("Đã lưu kiến thức AI vào hệ thống.", "已保存 AI 知识库到系统。");
      setNotice(msg);
      toastOk(msg);
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không lưu được kiến thức", "无法保存知识库"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setSavingKnowledge(false);
    }
  }

  async function syncToDify() {
    setSyncingKnowledge(true);
    setError(null);
    setNotice(null);
    try {
      // Save latest edits first if user changed knowledge text or dataset settings
      if (datasetApiKey.trim() || (datasetId.trim() && datasetId.trim() !== (config?.dataset_id ?? ""))) {
        const updatedCfg = await api<DifyConfig>("/api/v1/admin/dify", {
          method: "PUT",
          body: {
            base_url: baseUrl.trim(),
            ...(datasetApiKey.trim() ? { dataset_api_key: datasetApiKey.trim() } : {}),
            dataset_id: datasetId.trim() || null,
            enabled,
            auto_reply_enabled: autoReplyEnabled,
            auto_reply_channels: channels,
            auto_reply_stations: selectedStations,
            copilot_enabled: copilotEnabled,
            handoff_keywords: handoffKeywords,
            max_auto_replies: maxAutoReplies,
            daily_token_limit: dailyTokenLimit,
            timeout_ms: timeoutMs,
          },
        });
        applyConfig(updatedCfg);
        setDatasetApiKey("");
      }
      await api<DifyKnowledge>("/api/v1/admin/dify/knowledge", {
        method: "PUT",
        body: { system_prompt: systemPrompt, knowledge_content: knowledgeContent },
      });
      const res = await api<{ document_id: string; name: string; indexing_status: string; created: boolean; synced_at: string }>(
        "/api/v1/admin/dify/knowledge/sync",
        {
          method: "POST",
          body: { dataset_id: datasetId.trim() || undefined },
        },
      );
      await loadAll();
      const msg = res.created
        ? tr(`Đã tạo mới tài liệu "${res.name}" trên Dify (${res.indexing_status}).`, `已在 Dify 新建文档“${res.name}”(${res.indexing_status})。`)
        : tr(`Đã cập nhật đè tài liệu "${res.name}" trên Dify (${res.indexing_status}).`, `已在 Dify 更新文档“${res.name}”(${res.indexing_status})。`);
      setNotice(msg);
      toastOk(msg);
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Đồng bộ lên Dify thất bại", "同步到 Dify 失败"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setSyncingKnowledge(false);
    }
  }

  async function sendTestChat() {
    const q = testQuery.trim();
    if (!q || sendingTest) {
      return;
    }
    setSendingTest(true);
    setError(null);
    try {
      const res = await api<{
        answer: string;
        conversation_id: string;
        usage: TestUsage;
        latency_ms: number;
      }>("/api/v1/admin/dify/test-chat", {
        method: "POST",
        body: {
          query: q,
          ...(testConvId ? { conversation_id: testConvId } : {}),
          ...(testStation ? { station_code: testStation } : {}),
        },
      });
      if (res.conversation_id) {
        setTestConvId(res.conversation_id);
      }
      setTestTurns((prev) => [
        ...prev,
        {
          id: `${Date.now()}-${prev.length}`,
          query: q,
          answer: res.answer,
          usage: res.usage,
          latency_ms: res.latency_ms,
        },
      ]);
      setTestQuery("");
      setConfig((prev) =>
        prev
          ? {
              ...prev,
              today_tokens: prev.today_tokens + res.usage.total_tokens,
              today_calls: prev.today_calls + 1,
              today_price: prev.today_price + res.usage.total_price,
            }
          : prev,
      );
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Gọi thử Dify thất bại", "Dify 测试调用失败"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setSendingTest(false);
    }
  }

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(systemPrompt);
      toastOk(tr("Đã sao chép System Prompt. Dán vào Instructions của App Dify.", "已复制 System Prompt，请粘贴到 Dify 应用的提示词中。"));
    } catch {
      toastFail(tr("Không sao chép được tự động, hãy bôi đen và copy thủ công.", "无法自动复制，请手动选择复制。"));
    }
  }

  const sessionTokens = testTurns.reduce((sum, turn) => sum + turn.usage.total_tokens, 0);
  const sessionPrice = testTurns.reduce((sum, turn) => sum + turn.usage.total_price, 0);
  const chunkCount = knowledgeContent.split(/\n===\n/).filter((part) => part.trim().length > 0).length;
  const budgetPct =
    config && config.daily_token_limit > 0
      ? Math.min(100, Math.round((config.today_tokens / config.daily_token_limit) * 100))
      : 0;

  return (
    <section>
      <div className="page-header">
        <div>
          <Typography.Title level={3} className="page-header__title">
            <RobotOutlined /> {tr("Cấu hình AI Dify", "Dify AI 配置")}
          </Typography.Title>
          <Typography.Text type="secondary">
            {tr(
              "Kết nối Server 87 sang Dify (Server 78), quản lý kiến thức CSKH VIP, bật tự động trả lời & gợi ý cho nhân viên, và kiểm soát hạn mức token.",
              "将 87 服务器连接到 Dify（78 服务器），管理 CSKH VIP 知识库、自动回复、客服建议并控制 Token 额度。",
            )}
          </Typography.Text>
        </div>
        <Space wrap>
          {config ? (
            <Tag color={config.enabled ? "green" : config.configured ? "gold" : "default"}>
              {config.enabled
                ? tr("AI đang bật", "AI 已开启")
                : config.configured
                  ? tr("Đã cấu hình · Đang tắt", "已配置 · 已关闭")
                  : tr("Chưa cấu hình", "未配置")}
            </Tag>
          ) : null}
          {props.onOpenUsage ? (
            <Button icon={<ThunderboltOutlined />} onClick={props.onOpenUsage}>
              {tr("Xem báo cáo Token", "查看 Token 报表")}
            </Button>
          ) : null}
          <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void loadAll()}>
            {tr("Tải lại", "刷新")}
          </Button>
        </Space>
      </div>

      {error ? <ErrorAlert error={error} /> : null}
      <Flash text={notice} />

      {config ? (
        <div className="ai-kpi-grid" style={{ marginBottom: 16 }}>
          <article className="ai-kpi-card">
            <p className="ai-kpi-card__label">{tr("Token hôm nay (giờ VN)", "今日 Token（越南时间）")}</p>
            <p className="ai-kpi-card__value">{config.today_tokens.toLocaleString("vi-VN")}</p>
            <p className="ai-kpi-card__sub">
              {tr(`${config.today_calls} lượt gọi · $${config.today_price.toFixed(5)}`, `${config.today_calls} 次调用 · $${config.today_price.toFixed(5)}`)}
            </p>
            {config.daily_token_limit > 0 ? (
              <Progress percent={budgetPct} size="small" status={budgetPct >= 95 ? "exception" : "active"} />
            ) : null}
          </article>
          <article className="ai-kpi-card">
            <p className="ai-kpi-card__label">{tr("Chế độ tự trả lời", "自动回复模式")}</p>
            <p className="ai-kpi-card__value">
              {config.enabled && config.auto_reply_enabled ? tr("Đang chạy", "运行中") : tr("Tắt", "关闭")}
            </p>
            <p className="ai-kpi-card__sub">
              {config.auto_reply_channels.join(", ") || "—"} · {config.auto_reply_stations.length > 0 ? config.auto_reply_stations.join(", ") : tr("Mọi đài", "全部站点")}
            </p>
          </article>
          <article className="ai-kpi-card">
            <p className="ai-kpi-card__label">{tr("Gợi ý AI (Copilot)", "AI 回复建议")}</p>
            <p className="ai-kpi-card__value">
              {config.enabled && config.copilot_enabled ? tr("Đang bật", "已开启") : tr("Tắt", "关闭")}
            </p>
            <p className="ai-kpi-card__sub">
              {tr("Hiện nút Gợi ý AI trong hộp thư & cửa sổ chat", "在收件箱与聊天窗口显示 AI 建议按钮")}
            </p>
          </article>
          <article className="ai-kpi-card">
            <p className="ai-kpi-card__label">{tr("Đồng bộ Kiến thức Dify", "Dify 知识库同步")}</p>
            <p className="ai-kpi-card__value">
              {config.knowledge_synced_at ? formatStamp(config.knowledge_synced_at) : tr("Chưa đồng bộ", "尚未同步")}
            </p>
            <p className="ai-kpi-card__sub">
              {config.dataset_id ? `Dataset: ${config.dataset_id.slice(0, 14)}…` : tr("Chưa chọn Dataset ID", "未选择 Dataset ID")}
            </p>
          </article>
        </div>
      ) : null}

      <Tabs
        items={[
          {
            key: "connect",
            label: tr("Kết nối & Chế độ AI", "连接与 AI 模式"),
            children: (
              <div className="panel-card">
                <Form layout="vertical" disabled={!props.canWrite}>
                  <div className="ai-form-grid">
                    <Form.Item
                      label={tr("Địa chỉ Dify API (Server 78)", "Dify API 地址（78 服务器）")}
                      extra={tr("Ví dụ: http://10.x.x.78/v1 hoặc https://dify.domain.com/v1 (tự thêm /v1 nếu thiếu).", "示例：http://10.x.x.78/v1（如未带 /v1 会自动补全）。")}
                    >
                      <Input
                        value={baseUrl}
                        placeholder="http://192.168.1.78/v1"
                        onChange={(e) => setBaseUrl(e.target.value)}
                      />
                    </Form.Item>
                    <Form.Item
                      label={
                        <Space>
                          <span>App API Key (Chatbot / Chatflow)</span>
                          {config?.has_app_key ? <Tag color="green">{tr("Đã lưu mã hóa", "已加密保存")}</Tag> : null}
                        </Space>
                      }
                      extra={tr("Lấy ở Dify → Studio → App → API Access (dạng app-...). Để trống nếu giữ nguyên key cũ.", "在 Dify 应用的 API Access 获取（app-...）。留空则保持原 Key。")}
                    >
                      <Input.Password
                        value={appApiKey}
                        placeholder={config?.has_app_key ? tr("Nhập key mới nếu muốn thay đổi", "如需更换请输入新 Key") : "app-xxxxxxxxxxxxxxxx"}
                        onChange={(e) => setAppApiKey(e.target.value)}
                      />
                    </Form.Item>
                  </div>

                  <Space style={{ marginBottom: 16 }} wrap>
                    <Button icon={<ApiOutlined />} loading={testing} onClick={() => void testConnection()}>
                      {tr("Kiểm tra kết nối Dify", "测试连接 Dify")}
                    </Button>
                  </Space>

                  <Divider />

                  <div className="ai-switch-row">
                    <div>
                      <strong>{tr("Bật tích hợp AI Dify", "启用 Dify AI 集成")}</strong>
                      <p className="page-note">{tr("Công tắc tổng. Tắt nút này sẽ dừng toàn bộ tự động trả lời và gợi ý AI.", "总开关。关闭后将停止所有自动回复与 AI 建议。")}</p>
                    </div>
                    <Switch checked={enabled} onChange={setEnabled} />
                  </div>

                  <div className="ai-switch-row">
                    <div>
                      <strong>{tr("Bật nút Gợi ý AI cho nhân viên (Copilot)", "启用客服 AI 回复建议（Copilot）")}</strong>
                      <p className="page-note">{tr("Nhân viên bấm nút Gợi ý AI trong khung chat để Dify soạn câu trả lời, nhân viên duyệt/sửa rồi mới gửi.", "客服在聊天框点击「AI 建议」生成草稿，审核修改后再发送。")}</p>
                    </div>
                    <Switch checked={copilotEnabled} onChange={setCopilotEnabled} />
                  </div>

                  <div className="ai-switch-row">
                    <div>
                      <strong>{tr("Bật AI tự động trả lời khách (Auto-reply)", "启用 AI 自动回复客户")}</strong>
                      <p className="page-note">{tr("Khi khách nhắn mới, worker gọi Dify tự trả lời. Khi nhân viên nhắn lại hoặc khách gọi người thật, AI tự dừng cho hội thoại đó.", "客户发消息时后台自动调用 Dify 回复。客服介入回复或客户要求人工时，该会话自动关闭 AI。")}</p>
                    </div>
                    <Switch checked={autoReplyEnabled} onChange={setAutoReplyEnabled} />
                  </div>

                  <Divider />

                  <div className="ai-form-grid">
                    <Form.Item label={tr("Kênh AI tự động trả lời", "自动回复渠道")}>
                      <Checkbox.Group
                        value={channels}
                        options={[
                          { label: "Web Chat", value: "web_chat" },
                          { label: "Telegram", value: "telegram" },
                        ]}
                        onChange={(values) => setChannels(values.map(String))}
                      />
                    </Form.Item>
                    <Form.Item
                      label={tr("Giới hạn theo Hậu đài (để trống = tất cả)", "按站点限制（留空 = 全部站点）")}
                    >
                      <Select
                        mode="multiple"
                        allowClear
                        value={selectedStations}
                        placeholder={tr("Tất cả hậu đài", "全部站点")}
                        options={stations.map((code) => ({ value: code, label: code }))}
                        onChange={setSelectedStations}
                      />
                    </Form.Item>
                  </div>

                  <div className="ai-form-grid ai-form-grid--3">
                    <Form.Item
                      label={tr("Tối đa lượt AI tự trả lời / hội thoại", "单会话最大自动回复次数")}
                      extra={tr("0 = không giới hạn. Chạm mức này sẽ tự chuyển nhân viên.", "0 = 不限制。达到上限自动转人工。")}
                    >
                      <InputNumber min={0} max={100} style={{ width: "100%" }} value={maxAutoReplies} onChange={(v) => setMaxAutoReplies(Number(v ?? 0))} />
                    </Form.Item>
                    <Form.Item
                      label={tr("Hạn mức Token / ngày (0 = không giới hạn)", "每日 Token 上限（0 = 不限制）")}
                      extra={tr("Khóa trần chi phí theo ngày (giờ VN) cho cả auto-reply & Copilot.", "按越南时间每日控制自动回复与建议的总 Token 上限。")}
                    >
                      <InputNumber min={0} max={1_000_000_000} step={10_000} style={{ width: "100%" }} value={dailyTokenLimit} onChange={(v) => setDailyTokenLimit(Number(v ?? 0))} />
                    </Form.Item>
                    <Form.Item
                      label={tr("Timeout gọi Dify (ms)", "Dify 调用超时（ms）")}
                    >
                      <InputNumber min={3000} max={90000} step={1000} style={{ width: "100%" }} value={timeoutMs} onChange={(v) => setTimeoutMs(Number(v ?? 25000))} />
                    </Form.Item>
                  </div>

                  <Form.Item
                    label={tr("Từ khóa tự chuyển nhân viên (Handoff)", "自动转人工关键词")}
                    extra={tr("Khi tin nhắn khách chứa các từ này, AI phản hồi lần cuối rồi tắt tự động trả lời để nhân viên tiếp quản.", "客户消息包含这些关键词时，AI 回复后自动暂停该会话并交由人工处理。")}
                  >
                    <Select
                      mode="tags"
                      value={handoffKeywords}
                      onChange={setHandoffKeywords}
                      tokenSeparators={[","]}
                      placeholder={tr("Nhập từ khóa rồi ấn Enter", "输入关键词后按 Enter")}
                    />
                  </Form.Item>

                  {props.canWrite ? (
                    <Button type="primary" loading={saving} onClick={() => void saveConfig()}>
                      {tr("Lưu cấu hình AI Dify", "保存 Dify AI 配置")}
                    </Button>
                  ) : null}
                </Form>
              </div>
            ),
          },
          {
            key: "knowledge",
            label: tr("Kiến thức AI & Đồng bộ Dify", "AI 知识库与同步"),
            children: (
              <div className="panel-card">
                <Alert
                  type="info"
                  showIcon
                  style={{ marginBottom: 16 }}
                  message={tr("Kiến thức đã chuẩn hóa từ file KIẾN THỨC AI.docx", "已从 KIẾN THỨC AI.docx 标准化整理")}
                  description={tr(
                    "Đã trích đủ 14 bảng Excel (lọc trùng còn 145 cặp Q&A + 4 hội thoại mẫu), sửa mâu thuẫn 'Em là BOT à?' theo đúng quy tắc không giả danh người thật và chia đoạn bằng dấu === để tối ưu token trên Dify.",
                    "已完整提取 14 张嵌入表格（去重后 145 组问答 + 4 段真实对话示例），统一了不冒充真人的规范，并按 === 分段以节省 Dify 检索 Token。",
                  )}
                />

                <div className="ai-form-grid">
                  <Form.Item
                    label={
                      <Space>
                        <span>Dataset API Key (Dify Knowledge API)</span>
                        {config?.has_dataset_key ? <Tag color="green">{tr("Đã lưu mã hóa", "已加密保存")}</Tag> : null}
                      </Space>
                    }
                    extra={tr("Lấy ở Dify → Knowledge → API Access (dạng dataset-...). Chỉ cần khi đồng bộ trực tiếp từ CMS.", "在 Dify → 知识库 → API Access 获取（dataset-...），用于从 CMS 一键同步。")}
                  >
                    <Input.Password
                      disabled={!props.canWrite}
                      value={datasetApiKey}
                      placeholder={config?.has_dataset_key ? tr("Nhập key mới nếu muốn đổi", "如需更换请输入新 Key") : "dataset-xxxxxxxxxxxxxxxx"}
                      onChange={(e) => setDatasetApiKey(e.target.value)}
                    />
                  </Form.Item>
                  <Form.Item
                    label={tr("Dataset ID trên Dify", "Dify 知识库 Dataset ID")}
                    extra={
                      <Space wrap>
                        <span>{tr("Chọn từ danh sách Dify hoặc dán ID trực tiếp.", "从 Dify 列表选择或直接粘贴 ID。")}</span>
                        {props.canWrite ? (
                          <Button size="small" loading={loadingDatasets} onClick={() => void fetchDatasets()}>
                            {tr("Tải danh sách kho từ Dify", "从 Dify 获取知识库列表")}
                          </Button>
                        ) : null}
                      </Space>
                    }
                  >
                    {datasets.length > 0 ? (
                      <Select
                        disabled={!props.canWrite}
                        showSearch
                        allowClear
                        value={datasetId || undefined}
                        placeholder={tr("Chọn kho kiến thức trên Dify", "选择 Dify 知识库")}
                        options={datasets.map((d) => ({
                          value: d.id,
                          label: `${d.name} (${d.document_count} docs · ${d.id.slice(0, 8)}…)`,
                        }))}
                        onChange={(v) => setDatasetId(v ?? "")}
                      />
                    ) : (
                      <Input
                        disabled={!props.canWrite}
                        value={datasetId}
                        placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                        onChange={(e) => setDatasetId(e.target.value)}
                      />
                    )}
                  </Form.Item>
                </div>

                <Divider />

                <div className="ai-kb-head">
                  <div>
                    <strong>{tr("1. System Prompt (Dán vào Instructions của App Dify)", "1. System Prompt（粘贴到 Dify 应用提示词）")}</strong>
                    <p className="page-note">
                      {tr(`${systemPrompt.length.toLocaleString("vi-VN")} ký tự`, `${systemPrompt.length.toLocaleString("vi-VN")} 字符`)}
                    </p>
                  </div>
                  <Space wrap>
                    <Button size="small" icon={<CopyOutlined />} onClick={() => void copyPrompt()}>
                      {tr("Sao chép Prompt", "复制 Prompt")}
                    </Button>
                    <Button
                      size="small"
                      icon={<DownloadOutlined />}
                      href={toApiUrl("/api/v1/admin/dify/knowledge/export?format=prompt")}
                    >
                      {tr("Tải Prompt (.md)", "下载 Prompt (.md)")}
                    </Button>
                  </Space>
                </div>
                <Input.TextArea
                  disabled={!props.canWrite}
                  value={systemPrompt}
                  rows={8}
                  style={{ marginBottom: 20, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 13 }}
                  onChange={(e) => setSystemPrompt(e.target.value)}
                />

                <div className="ai-kb-head">
                  <div>
                    <strong>{tr("2. Nội dung Kho kiến thức (Knowledge Base Markdown)", "2. 知识库内容（Knowledge Base Markdown）")}</strong>
                    <p className="page-note">
                      {tr(
                        `${knowledgeContent.length.toLocaleString("vi-VN")} ký tự · ${chunkCount} đoạn (tách bằng ===)`,
                        `${knowledgeContent.length.toLocaleString("vi-VN")} 字符 · ${chunkCount} 段（以 === 分隔）`,
                      )}
                      {knowledge?.knowledge_synced_at ? ` · ${tr("Đồng bộ gần nhất", "最近同步")}: ${formatStamp(knowledge.knowledge_synced_at)}` : ""}
                    </p>
                  </div>
                  <Space wrap>
                    <Button
                      size="small"
                      icon={<DownloadOutlined />}
                      href={toApiUrl("/api/v1/admin/dify/knowledge/export?format=md")}
                    >
                      {tr("Tải Markdown (.md)", "下载 Markdown (.md)")}
                    </Button>
                    <Button
                      size="small"
                      icon={<DownloadOutlined />}
                      href={toApiUrl("/api/v1/admin/dify/knowledge/export?format=csv")}
                    >
                      {tr("Tải Q&A (.csv)", "下载 Q&A (.csv)")}
                    </Button>
                  </Space>
                </div>
                <Input.TextArea
                  disabled={!props.canWrite}
                  value={knowledgeContent}
                  rows={16}
                  style={{ marginBottom: 16, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 13 }}
                  onChange={(e) => setKnowledgeContent(e.target.value)}
                />

                {props.canWrite ? (
                  <Space wrap>
                    <Button loading={savingKnowledge} onClick={() => void saveKnowledge(false)}>
                      {tr("Lưu kiến thức trên CMS", "保存知识库到 CMS")}
                    </Button>
                    <Button
                      type="primary"
                      icon={<CloudUploadOutlined />}
                      loading={syncingKnowledge}
                      onClick={() => void syncToDify()}
                    >
                      {tr("Lưu & Đồng bộ lên Dify", "保存并同步到 Dify")}
                    </Button>
                    <Popconfirm
                      title={tr("Khôi phục lại bộ kiến thức chuẩn mặc định?", "恢复默认标准化知识库？")}
                      okText={tr("Khôi phục", "恢复")}
                      cancelText={tr("Hủy", "取消")}
                      onConfirm={() => void saveKnowledge(true)}
                    >
                      <Button danger disabled={savingKnowledge}>
                        {tr("Khôi phục mẫu chuẩn", "恢复默认模板")}
                      </Button>
                    </Popconfirm>
                  </Space>
                ) : null}
              </div>
            ),
          },
          {
            key: "sandbox",
            label: tr("Thử nghiệm & Đo Token trực tiếp", "实时测试与 Token 测量"),
            children: (
              <div className="panel-card ai-sandbox">
                <div className="ai-sandbox__toolbar">
                  <Space wrap>
                    <Select
                      allowClear
                      style={{ width: 150 }}
                      value={testStation || undefined}
                      placeholder={tr("Chọn đài thử", "选择测试站点")}
                      options={stations.map((code) => ({ value: code, label: code }))}
                      onChange={(v) => setTestStation(v ?? "")}
                    />
                    <Button
                      onClick={() => {
                        setTestConvId("");
                        setTestTurns([]);
                      }}
                    >
                      {tr("Hội thoại mới", "新会话")}
                    </Button>
                  </Space>
                  <Space wrap>
                    <Tag color="blue">{tr(`Phiên thử: ${sessionTokens.toLocaleString("vi-VN")} tokens`, `本次测试：${sessionTokens.toLocaleString("vi-VN")} tokens`)}</Tag>
                    <Tag color="green">${sessionPrice.toFixed(5)}</Tag>
                  </Space>
                </div>

                <div className="ai-sandbox__thread">
                  {testTurns.length === 0 ? (
                    <p className="chat-empty">
                      {tr(
                        'Gửi thử 1 tin nhắn khách (ví dụ: "Alo em, anh nhận được SMS", "Em là BOT à?", "Lâu thế em?") để kiểm tra câu trả lời Dify và đo chính xác số token tiêu thụ.',
                        '发送一条模拟客户消息（如“Alo em, anh nhận được SMS”），测试 Dify 回复并实时查看精确 Token 消耗。',
                      )}
                    </p>
                  ) : null}
                  {testTurns.map((turn) => (
                    <div key={turn.id} className="ai-sandbox__turn">
                      <div className="chat-bubble chat-bubble--customer">
                        <p>{turn.query}</p>
                      </div>
                      <div className="chat-bubble chat-bubble--bot">
                        <span className="chat-who">AI Dify</span>
                        <p style={{ whiteSpace: "pre-wrap" }}>{turn.answer}</p>
                        <div className="ai-sandbox__metrics">
                          <Tag>In: {turn.usage.prompt_tokens.toLocaleString("vi-VN")}</Tag>
                          <Tag>Out: {turn.usage.completion_tokens.toLocaleString("vi-VN")}</Tag>
                          <Tag color="blue">{tr("Tổng", "总计")}: {turn.usage.total_tokens.toLocaleString("vi-VN")} tok</Tag>
                          <Tag color="green">
                            {turn.usage.currency} {turn.usage.total_price.toFixed(6)}
                          </Tag>
                          <Tag>{turn.latency_ms} ms</Tag>
                          <Tag>KB: {turn.usage.retriever_count}</Tag>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <Form
                  className="chat-compose"
                  onFinish={() => void sendTestChat()}
                >
                  <Input
                    disabled={!props.canWrite || sendingTest}
                    value={testQuery}
                    placeholder={tr("Nhập câu hỏi khách để thử Dify...", "输入客户消息测试 Dify...")}
                    onChange={(e) => setTestQuery(e.target.value)}
                  />
                  <Button
                    type="primary"
                    htmlType="submit"
                    icon={<SendOutlined />}
                    loading={sendingTest}
                    disabled={!props.canWrite || !testQuery.trim()}
                  >
                    {tr("Gửi thử", "发送测试")}
                  </Button>
                </Form>
              </div>
            ),
          },
        ]}
      />
    </section>
  );
}
