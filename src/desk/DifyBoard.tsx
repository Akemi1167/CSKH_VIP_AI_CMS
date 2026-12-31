import {
  ApiOutlined,
  CloudUploadOutlined,
  CopyOutlined,
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  FileMarkdownOutlined,
  FileTextOutlined,
  PlusOutlined,
  ReloadOutlined,
  RobotOutlined,
  SaveOutlined,
  SearchOutlined,
  SendOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import {
  Button,
  Checkbox,
  Divider,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Progress,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
} from "antd";
import type { TableColumnsType } from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError, api, toApiUrl } from "../api.ts";
import { formatStamp } from "../copy.ts";
import { toastFail, toastOk } from "../toast.tsx";
import { ErrorAlert } from "../ui.tsx";
import { ChatMarkdownText } from "./ChatMarkdownText.tsx";
import { KnowledgeItemModal } from "./KnowledgeItemModal.tsx";
import { RichDocEditor } from "./RichDocEditor.tsx";
import { markdownToRichHtml, summarizeMarkdownText } from "./aiMarkdown.ts";
import { useTr } from "./language.tsx";
import { clientPagination } from "./pager.tsx";

type DifyConfig = {
  configured: boolean;
  base_url: string;
  has_app_key: boolean;
  has_dataset_key: boolean;
  dataset_id: string | null;
  dataset_document_id: string | null;
  enabled: boolean;
  auto_reply_enabled: boolean;
  auto_reply_all_chats: boolean;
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

type KnowledgeItem = {
  id: string;
  category: string;
  question: string;
  alias: string[];
  content: string;
  enabled: boolean;
  sort_order: number;
  updated_at: string;
};

type DifyKnowledge = {
  items: KnowledgeItem[];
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

const SUGGESTED_CATEGORIES = [
  "Tiếp nhận khách hàng",
  "Tiến độ cộng điểm",
  "Chờ lâu & chuyển CSKH",
  "Cộng điểm thành công",
  "Lịch khuyến mãi",
  "Điểm & ưu đãi",
  "Khách quay lại",
  "Độ tin cậy & bảo mật",
  "Hỏi thăm & trò chuyện",
  "Giao tiếp ngắn & AI",
  "Hội thoại mẫu",
];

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

  // Connection & mode fields
  const [baseUrl, setBaseUrl] = useState("");
  const [appApiKey, setAppApiKey] = useState("");
  const [datasetApiKey, setDatasetApiKey] = useState("");
  const [datasetId, setDatasetId] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [autoReplyEnabled, setAutoReplyEnabled] = useState(false);
  const [autoReplyAllChats, setAutoReplyAllChats] = useState(false);
  const [activeTab, setActiveTab] = useState<string>("knowledge");
  const [enablingAllChats, setEnablingAllChats] = useState(false);
  const [channels, setChannels] = useState<string[]>(["web_chat", "telegram"]);
  const [selectedStations, setSelectedStations] = useState<string[]>([]);
  const [copilotEnabled, setCopilotEnabled] = useState(true);
  const [handoffKeywords, setHandoffKeywords] = useState<string[]>([]);
  const [maxAutoReplies, setMaxAutoReplies] = useState<number>(10);
  const [dailyTokenLimit, setDailyTokenLimit] = useState<number>(0);
  const [timeoutMs, setTimeoutMs] = useState<number>(25000);

  // Knowledge items & modals
  const [knowledge, setKnowledge] = useState<DifyKnowledge | null>(null);
  const [items, setItems] = useState<KnowledgeItem[]>([]);
  const [systemPrompt, setSystemPrompt] = useState("");
  const [kbQuery, setKbQuery] = useState("");
  const [kbCategory, setKbCategory] = useState<string>("");
  const [syncingKnowledge, setSyncingKnowledge] = useState(false);
  const [loadingDatasets, setLoadingDatasets] = useState(false);
  const [datasets, setDatasets] = useState<DatasetItem[]>([]);

  // Item modal state (create or edit)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [itemCategory, setItemCategory] = useState("");
  const [itemQuestion, setItemQuestion] = useState("");
  const [itemAlias, setItemAlias] = useState<string[]>([]);
  const [itemContent, setItemContent] = useState("");
  const [itemEnabled, setItemEnabled] = useState(true);
  const [itemBusy, setItemBusy] = useState(false);

  // Prompt & Markdown preview modals
  const [promptModalOpen, setPromptModalOpen] = useState(false);
  const [savingPrompt, setSavingPrompt] = useState(false);
  const [mdModalOpen, setMdModalOpen] = useState(false);
  const [docViewMode, setDocViewMode] = useState<"doc" | "md">("doc");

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
    setAutoReplyAllChats(Boolean(data.auto_reply_all_chats));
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
    setItems(kb.items);
    setSystemPrompt(kb.system_prompt);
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
        const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tải được cấu hình Trợ lý AI", "无法加载 AI 助手配置"), "");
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
          auto_reply_all_chats: autoReplyAllChats,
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
      const msg = tr("Đã lưu cấu hình ABCVIP AI.", "已保存 ABCVIP AI 配置。");
      toastOk(msg);
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không lưu được cấu hình ABCVIP AI", "无法保存 ABCVIP AI 配置"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setSaving(false);
    }
  }

  async function toggleAllChatsQuick(next: boolean) {
    if (!config?.configured || saving) {
      setActiveTab("connect");
      toastFail(tr("Vui lòng thiết lập kết nối trong tab Cấu hình kết nối trước.", "请先在连接配置中完成连接设置。"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await api<DifyConfig>("/api/v1/admin/dify", {
        method: "PUT",
        body: {
          base_url: baseUrl.trim(),
          dataset_id: datasetId.trim() || null,
          enabled: next ? true : enabled,
          auto_reply_enabled: next ? true : autoReplyEnabled,
          auto_reply_all_chats: next,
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
      toastOk(
        next
          ? tr("Đã bật AI tự động trả lời cho mọi chat (kể cả khách chưa đối chiếu).", "已为所有对话开启 AI 自动回复（含未核验客户）。")
          : tr("Đã tắt chế độ mọi chat (chỉ trả lời theo bộ lọc & khách đã đối chiếu).", "已关闭全对话模式（按渠道/站点与已核验客户回复）。"),
      );
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không cập nhật được trạng thái AI", "无法更新 AI 状态"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setSaving(false);
    }
  }

  async function enableAllOpenChats() {
    setEnablingAllChats(true);
    setError(null);
    try {
      const res = await api<{ updated: number }>("/api/v1/admin/dify/conversations/enable-all", {
        method: "POST",
      });
      toastOk(
        res.updated > 0
          ? tr(`Đã bật lại AI cho ${res.updated} hội thoại đang mở.`, `已为 ${res.updated} 个进行中的会话重新开启 AI。`)
          : tr("Toàn bộ hội thoại đang mở đều đã bật AI sẵn.", "所有进行中的会话均已处于 AI 开启状态。"),
      );
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không bật lại được AI cho các hội thoại", "无法为会话重新开启 AI"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setEnablingAllChats(false);
    }
  }

  async function testConnection() {
    setTesting(true);
    setError(null);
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
      toastOk(msg);
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Kết nối ABCVIP AI thất bại", "ABCVIP AI 连接失败"), "");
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
        toastFail(tr("Chưa thấy Kho kiến thức nào trên ABCVIP AI.", "ABCVIP AI 上尚未找到知识库。"));
      } else {
        toastOk(tr(`Đã tải ${res.items.length} kho kiến thức từ Dify.`, `已从 Dify 加载 ${res.items.length} 个知识库。`));
      }
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tải được danh sách kho ABCVIP AI", "无法加载 ABCVIP AI 知识库列表"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setLoadingDatasets(false);
    }
  }

  function openCreateModal() {
    setEditingId(null);
    setItemCategory(kbCategory || SUGGESTED_CATEGORIES[0] || "");
    setItemQuestion("");
    setItemAlias([]);
    setItemContent("");
    setItemEnabled(true);
    setModalOpen(true);
  }

  function openEditModal(item: KnowledgeItem) {
    setEditingId(item.id);
    setItemCategory(item.category);
    setItemQuestion(item.question);
    setItemAlias(item.alias);
    setItemContent(item.content);
    setItemEnabled(item.enabled);
    setModalOpen(true);
  }

  async function saveModalItem() {
    if (!itemQuestion.trim() || !itemContent.trim()) {
      toastFail(tr("Vui lòng nhập đầy đủ Question và Content.", "请填写完整的 Question 和 Content。"));
      return;
    }
    setItemBusy(true);
    setError(null);
    try {
      const payload = {
        category: itemCategory.trim(),
        question: itemQuestion.trim(),
        alias: itemAlias.map((a) => a.trim()).filter(Boolean),
        content: itemContent.trim(),
        enabled: itemEnabled,
      };
      if (editingId) {
        await api<KnowledgeItem>(`/api/v1/admin/dify/knowledge/items/${editingId}`, {
          method: "PUT",
          body: payload,
        });
        toastOk(tr("Đã cập nhật mục kiến thức.", "已更新知识条目。"));
      } else {
        await api<KnowledgeItem>("/api/v1/admin/dify/knowledge/items", {
          method: "POST",
          body: payload,
        });
        toastOk(tr("Đã thêm mục kiến thức mới.", "已新增知识条目。"));
      }
      const fresh = await api<DifyKnowledge>("/api/v1/admin/dify/knowledge");
      setKnowledge(fresh);
      setItems(fresh.items);
      setModalOpen(false);
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không lưu được mục kiến thức", "无法保存知识条目"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setItemBusy(false);
    }
  }

  async function toggleItemEnabled(item: KnowledgeItem, next: boolean) {
    setError(null);
    try {
      const updated = await api<KnowledgeItem>(`/api/v1/admin/dify/knowledge/items/${item.id}`, {
        method: "PUT",
        body: {
          category: item.category,
          question: item.question,
          alias: item.alias,
          content: item.content,
          enabled: next,
        },
      });
      setItems((prev) => prev.map((row) => (row.id === item.id ? updated : row)));
      const fresh = await api<DifyKnowledge>("/api/v1/admin/dify/knowledge");
      setKnowledge(fresh);
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không đổi được trạng thái mục kiến thức", "无法切换状态"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    }
  }

  async function removeItem(itemId: string) {
    setItemBusy(true);
    setError(null);
    try {
      await api(`/api/v1/admin/dify/knowledge/items/${itemId}`, { method: "DELETE" });
      const fresh = await api<DifyKnowledge>("/api/v1/admin/dify/knowledge");
      setKnowledge(fresh);
      setItems(fresh.items);
      if (editingId === itemId) {
        setModalOpen(false);
      }
      toastOk(tr("Đã xóa mục kiến thức.", "已删除知识条目。"));
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không xóa được mục kiến thức", "无法删除知识条目"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setItemBusy(false);
    }
  }

  async function saveSystemPrompt() {
    setSavingPrompt(true);
    setError(null);
    try {
      const saved = await api<DifyKnowledge>("/api/v1/admin/dify/knowledge", {
        method: "PUT",
        body: { system_prompt: systemPrompt },
      });
      setKnowledge(saved);
      setSystemPrompt(saved.system_prompt);
      setPromptModalOpen(false);
      toastOk(tr("Đã lưu System Prompt.", "已保存 System Prompt。"));
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không lưu được System Prompt", "无法保存 System Prompt"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setSavingPrompt(false);
    }
  }

  async function resetDefaults() {
    setSyncingKnowledge(true);
    setError(null);
    try {
      const fresh = await api<DifyKnowledge>("/api/v1/admin/dify/knowledge/reset", {
        method: "POST",
        body: {},
      });
      setKnowledge(fresh);
      setItems(fresh.items);
      setSystemPrompt(fresh.system_prompt);
      toastOk(tr("Đã khôi phục bộ kiến thức CSKH VIP chuẩn.", "已恢复标准 CSKH VIP 知识库。"));
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không khôi phục được mẫu gốc", "无法恢复默认模板"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setSyncingKnowledge(false);
    }
  }

  async function syncToDify() {
    if (!baseUrl.trim()) {
      setActiveTab("connect");
      toastFail(tr("Vui lòng cấu hình kết nối trong tab Cấu hình kết nối trước khi đồng bộ.", "请先在连接配置中完成设置后再同步。"));
      return;
    }
    setSyncingKnowledge(true);
    setError(null);
    try {
      if (datasetApiKey.trim() || (datasetId.trim() && datasetId.trim() !== (config?.dataset_id ?? ""))) {
        const updatedCfg = await api<DifyConfig>("/api/v1/admin/dify", {
          method: "PUT",
          body: {
            base_url: baseUrl.trim(),
            ...(datasetApiKey.trim() ? { dataset_api_key: datasetApiKey.trim() } : {}),
            dataset_id: datasetId.trim() || null,
            enabled,
            auto_reply_enabled: autoReplyEnabled,
            auto_reply_all_chats: autoReplyAllChats,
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
      const res = await api<{ document_id: string; name: string; indexing_status: string; created: boolean; synced_at: string }>(
        "/api/v1/admin/dify/knowledge/sync",
        {
          method: "POST",
          body: { dataset_id: datasetId.trim() || undefined },
        },
      );
      await loadAll();
      const msg = res.created
        ? tr(`Đã đồng bộ mới file "${res.name}" (${res.indexing_status}).`, `已新建同步“${res.name}”(${res.indexing_status})。`)
        : tr(`Đã cập nhật đồng bộ file "${res.name}" (${res.indexing_status}).`, `已更新同步“${res.name}”(${res.indexing_status})。`);
      toastOk(msg);
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Đồng bộ kiến thức thất bại", "知识库同步失败"), "");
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
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Gọi thử ABCVIP AI thất bại", "ABCVIP AI 测试调用失败"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setSendingTest(false);
    }
  }

  async function copyText(text: string, okMsg: string) {
    try {
      await navigator.clipboard.writeText(text);
      toastOk(okMsg);
    } catch {
      toastFail(tr("Không sao chép được tự động.", "无法自动复制。"));
    }
  }

  const categories = useMemo(() => {
    const set = new Set<string>(SUGGESTED_CATEGORIES);
    for (const item of items) {
      if (item.category) set.add(item.category);
    }
    return [...set];
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = kbQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (kbCategory && item.category !== kbCategory) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        item.question.toLowerCase().includes(q) ||
        item.content.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.alias.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [items, kbCategory, kbQuery]);

  const activeCount = useMemo(() => items.filter((item) => item.enabled).length, [items]);

  const kbColumns: TableColumnsType<KnowledgeItem> = [
    {
      title: "#",
      width: 52,
      render: (_value, _row, index) => index + 1,
    },
    {
      title: "Question",
      dataIndex: "question",
      width: 280,
      render: (value: string, row) => (
        <div className="ai-kb-question">
          <strong>{value}</strong>
          {row.category ? <Tag style={{ marginTop: 4 }}>{row.category}</Tag> : null}
        </div>
      ),
    },
    {
      title: "Alias",
      dataIndex: "alias",
      width: 310,
      render: (aliases: string[]) =>
        aliases.length === 0 ? (
          <Typography.Text type="secondary">—</Typography.Text>
        ) : (
          <div className="ai-alias-list">
            {aliases.slice(0, 3).map((tag) => (
              <Tag key={tag} color="blue">
                {tag}
              </Tag>
            ))}
            {aliases.length > 3 ? <Tag>+{aliases.length - 3}</Tag> : null}
          </div>
        ),
    },
    {
      title: "Content",
      dataIndex: "content",
      render: (value: string) => <div className="ai-kb-preview">{summarizeMarkdownText(value) || "—"}</div>,
    },
    {
      title: tr("Bật", "启用"),
      dataIndex: "enabled",
      width: 72,
      render: (checked: boolean, row) => (
        <span onClick={(e) => e.stopPropagation()}>
          <Switch
            size="small"
            checked={checked}
            disabled={!props.canWrite}
            onChange={(next) => void toggleItemEnabled(row, next)}
          />
        </span>
      ),
    },
    {
      title: "",
      width: 86,
      render: (_value, row) => (
        <Space size={4} onClick={(e) => e.stopPropagation()}>
          <Button
            size="small"
            icon={<EditOutlined />}
            title={tr("Xem / Sửa", "查看 / 编辑")}
            onClick={() => openEditModal(row)}
          />
          {props.canWrite ? (
            <Popconfirm
              title={tr("Xóa mục kiến thức này?", "删除这条知识？")}
              okText={tr("Xóa", "删除")}
              cancelText={tr("Hủy", "取消")}
              onConfirm={() => void removeItem(row.id)}
            >
              <Button size="small" danger icon={<DeleteOutlined />} title={tr("Xóa", "删除")} />
            </Popconfirm>
          ) : null}
        </Space>
      ),
    },
  ];

  const sessionTokens = testTurns.reduce((sum, turn) => sum + turn.usage.total_tokens, 0);
  const sessionPrice = testTurns.reduce((sum, turn) => sum + turn.usage.total_price, 0);
  const budgetPct =
    config && config.daily_token_limit > 0
      ? Math.min(100, Math.round((config.today_tokens / config.daily_token_limit) * 100))
      : 0;

  return (
    <section>
      <div className="page-header">
        <div>
          <Typography.Title level={3} className="page-header__title">
            <RobotOutlined /> {tr("ABCVIP AI", "ABCVIP AI")}
          </Typography.Title>
          <Typography.Text type="secondary">
            {tr(
              "Quản lý kiến thức .md (Question / Alias / Content), thiết lập chế độ tự trả lời, gợi ý cho nhân viên và kiểm soát hạn mức token.",
              "管理 .md 知识库（Question / Alias / Content）、自动回复、客服建议并控制 Token 额度。",
            )}
          </Typography.Text>
        </div>
        <Space wrap>
          {config ? (
            <Tag color={config.enabled ? "green" : config.configured ? "gold" : "default"}>
              {config.enabled
                ? config.auto_reply_enabled && config.auto_reply_all_chats
                  ? tr("AI đang bật · Mọi chat", "AI 已开启 · 全对话")
                  : tr("AI đang bật", "AI 已开启")
                : config.configured
                  ? tr("Đã cấu hình · Đang tắt", "已配置 · 已关闭")
                  : tr("Chưa cấu hình", "未配置")}
            </Tag>
          ) : null}
          {config && props.canWrite ? (
            <span className="ai-state-pill" style={{ padding: "4px 10px" }}>
              <RobotOutlined />
              <span>{tr("AI cho mọi chat", "全对话 AI")}</span>
              <Switch
                size="small"
                loading={saving}
                checked={Boolean(config.enabled && config.auto_reply_enabled && config.auto_reply_all_chats)}
                onChange={(next) => void toggleAllChatsQuick(next)}
              />
            </span>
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
              {config.enabled && config.auto_reply_enabled
                ? config.auto_reply_all_chats
                  ? tr("Mọi chat", "全部对话")
                  : tr("Đang chạy", "运行中")
                : tr("Tắt", "关闭")}
            </p>
            <p className="ai-kpi-card__sub">
              {config.auto_reply_all_chats
                ? tr("Kể cả khách chưa đối chiếu · Mọi kênh & đài", "含未核验客户 · 全渠道与站点")
                : `${config.auto_reply_channels.join(", ") || "—"} · ${config.auto_reply_stations.length > 0 ? config.auto_reply_stations.join(", ") : tr("Mọi đài", "全部站点")}`}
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
            <p className="ai-kpi-card__label">{tr("Kho kiến thức (.md)", "知识库（.md）")}</p>
            <p className="ai-kpi-card__value">
              {tr(`${activeCount}/${items.length} mục`, `${activeCount}/${items.length} 条`)}
            </p>
            <p className="ai-kpi-card__sub">
              {config.knowledge_synced_at
                ? `${tr("Đồng bộ", "已同步")}: ${formatStamp(config.knowledge_synced_at)}`
                : tr("Chưa đồng bộ kho kiến thức", "知识库尚未同步")}
            </p>
          </article>
        </div>
      ) : null}

      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        items={[
          {
            key: "knowledge",
            label: tr(`Kiến thức AI (.md) (${items.length})`, `AI 知识库 (.md) (${items.length})`),
            children: (
              <div className="panel-card">
                <div className="filter-bar" style={{ justifyContent: "space-between", marginBottom: 14 }}>
                  <Space wrap>
                    <Input
                      allowClear
                      prefix={<SearchOutlined />}
                      style={{ width: 280 }}
                      value={kbQuery}
                      placeholder={tr("Tìm question, alias, content...", "搜索 question、alias、content...")}
                      onChange={(e) => setKbQuery(e.target.value)}
                    />
                    <Select
                      allowClear
                      style={{ width: 210 }}
                      value={kbCategory || undefined}
                      placeholder={tr("Tất cả danh mục", "全部分类")}
                      options={categories.map((c) => ({ value: c, label: c }))}
                      onChange={(v) => setKbCategory(v ?? "")}
                    />
                  </Space>
                  <Space wrap>
                    {props.canWrite ? (
                      <Button type="primary" icon={<PlusOutlined />} onClick={openCreateModal}>
                        {tr("Thêm kiến thức", "新增知识")}
                      </Button>
                    ) : null}
                    {props.canWrite ? (
                      <Button icon={<CloudUploadOutlined />} loading={syncingKnowledge} onClick={() => void syncToDify()}>
                        {tr("Đồng bộ kiến thức (.md)", "同步知识库 (.md)")}
                      </Button>
                    ) : null}
                    <Button
                      icon={<FileTextOutlined />}
                      onClick={() => {
                        setDocViewMode("doc");
                        setMdModalOpen(true);
                      }}
                    >
                      {tr("Xem / Tải .md", "查看 / 下载 .md")}
                    </Button>
                    <Button icon={<EditOutlined />} onClick={() => setPromptModalOpen(true)}>
                      System Prompt
                    </Button>
                    {props.canWrite ? (
                      <Popconfirm
                        title={tr("Khôi phục lại 38 mục kiến thức CSKH VIP chuẩn?", "恢复默认 38 条 CSKH VIP 知识？")}
                        okText={tr("Khôi phục", "恢复")}
                        cancelText={tr("Hủy", "取消")}
                        onConfirm={() => void resetDefaults()}
                      >
                        <Button danger disabled={syncingKnowledge}>
                          {tr("Mẫu chuẩn", "默认模板")}
                        </Button>
                      </Popconfirm>
                    ) : null}
                  </Space>
                </div>

                <p className="page-note" style={{ marginBottom: 10 }}>
                  {tr(
                    `Đang hiển thị ${filteredItems.length}/${items.length} mục (${activeCount} mục đang bật). Bấm vào bất kỳ dòng nào để mở cửa sổ xem/chỉnh sửa Question, Alias và Content.`,
                    `显示 ${filteredItems.length}/${items.length} 条（${activeCount} 条已启用）。点击任意一行打开弹窗查看/编辑 Question、Alias 和 Content。`,
                  )}
                </p>

                <Table
                  rowKey="id"
                  size="middle"
                  loading={loading}
                  columns={kbColumns}
                  dataSource={filteredItems}
                  pagination={clientPagination}
                  rowClassName={() => "ai-kb-row"}
                  onRow={(row) => ({
                    onClick: () => openEditModal(row),
                  })}
                  locale={{ emptyText: tr("Chưa có mục kiến thức nào khớp bộ lọc.", "没有匹配的知识条目。") }}
                />
              </div>
            ),
          },
          {
            key: "connect",
            label: tr("Cấu hình kết nối", "连接配置"),
            children: (
              <div className="panel-card">
                <Form layout="vertical" disabled={!props.canWrite}>
                  <div className="ai-form-grid">
                    <Form.Item
                      label={tr("Địa chỉ máy chủ ABCVIP AI", "ABCVIP AI 服务地址")}
                      extra={tr("Ví dụ: https://ai.domain.com/v1 hoặc http://10.x.x.78/v1 (chuẩn API /v1, tự thêm nếu thiếu).", "示例：https://ai.domain.com/v1 或 http://10.x.x.78/v1（如未带 /v1 会自动补全）。")}
                    >
                      <Input
                        value={baseUrl}
                        placeholder="https://ai.domain.com/v1"
                        onChange={(e) => setBaseUrl(e.target.value)}
                      />
                    </Form.Item>
                    <Form.Item
                      label={
                        <Space>
                          <span>{tr("App API Key (ABCVIP AI)", "App API Key（ABCVIP AI）")}</span>
                          {config?.has_app_key ? <Tag color="green">{tr("Đã lưu mã hóa", "已加密保存")}</Tag> : null}
                        </Space>
                      }
                      extra={tr("Lấy tại cổng quản trị ABCVIP AI → App → API Access (dạng app-...). Để trống nếu giữ nguyên key cũ.", "在 ABCVIP AI 管理端应用的 API Access 获取（app-...）。留空则保持原 Key。")}
                    >
                      <Input.Password
                        value={appApiKey}
                        placeholder={config?.has_app_key ? tr("Nhập key mới nếu muốn thay đổi", "如需更换请输入新 Key") : "app-xxxxxxxxxxxxxxxx"}
                        onChange={(e) => setAppApiKey(e.target.value)}
                      />
                    </Form.Item>
                  </div>

                  <div className="ai-form-grid">
                    <Form.Item
                      label={
                        <Space>
                          <span>{tr("Dataset API Key (ABCVIP AI)", "Dataset API Key（ABCVIP AI）")}</span>
                          {config?.has_dataset_key ? <Tag color="green">{tr("Đã lưu mã hóa", "已加密保存")}</Tag> : null}
                        </Space>
                      }
                      extra={tr("Dùng để đồng bộ file .md từ tab Kiến thức AI sang kho kiến thức ABCVIP AI.", "用于将知识库 .md 文件同步到 ABCVIP AI 知识库。")}
                    >
                      <Input.Password
                        value={datasetApiKey}
                        placeholder={config?.has_dataset_key ? tr("Nhập key mới nếu muốn thay đổi", "如需更换请输入新 Key") : "dataset-xxxxxxxxxxxxxxxx"}
                        onChange={(e) => setDatasetApiKey(e.target.value)}
                      />
                    </Form.Item>
                    <Form.Item
                      label={
                        <Space>
                          <span>{tr("Kho kiến thức (Dataset ID)", "知识库（Dataset ID）")}</span>
                          {props.canWrite ? (
                            <Button size="small" loading={loadingDatasets} onClick={() => void fetchDatasets()}>
                              {tr("Tải danh sách kho", "获取知识库")}
                            </Button>
                          ) : null}
                        </Space>
                      }
                    >
                      {datasets.length > 0 ? (
                        <Select
                          showSearch
                          allowClear
                          value={datasetId || undefined}
                          placeholder={tr("Chọn kho kiến thức ABCVIP AI", "选择 ABCVIP AI 知识库")}
                          options={datasets.map((d) => ({
                            value: d.id,
                            label: `${d.name} (${d.document_count} docs · ${d.id.slice(0, 8)}…)`,
                          }))}
                          onChange={(v) => setDatasetId(v ?? "")}
                        />
                      ) : (
                        <Input
                          value={datasetId}
                          placeholder="ds-xxxxxxxx-xxxx-xxxx-xxxx"
                          onChange={(e) => setDatasetId(e.target.value)}
                        />
                      )}
                    </Form.Item>
                  </div>

                  <Space style={{ marginBottom: 16 }} wrap>
                    <Button icon={<ApiOutlined />} loading={testing} onClick={() => void testConnection()}>
                      {tr("Kiểm tra kết nối ABCVIP AI", "测试连接 ABCVIP AI")}
                    </Button>
                  </Space>

                  <Divider />

                  <div className="ai-switch-row">
                    <div>
                      <strong>{tr("Bật ABCVIP AI", "启用 ABCVIP AI")}</strong>
                      <p className="page-note">{tr("Công tắc tổng. Tắt nút này sẽ dừng toàn bộ tự động trả lời và gợi ý AI.", "总开关。关闭后将停止所有自动回复与 AI 建议。")}</p>
                    </div>
                    <Switch checked={enabled} onChange={setEnabled} />
                  </div>

                  <div className="ai-switch-row">
                    <div>
                      <strong>{tr("Bật nút Gợi ý AI cho nhân viên (Copilot)", "启用客服 AI 回复建议（Copilot）")}</strong>
                      <p className="page-note">{tr("Nhân viên bấm nút Gợi ý AI trong khung chat để AI soạn câu trả lời, nhân viên duyệt/sửa rồi mới gửi.", "客服在聊天框点击「AI 建议」生成草稿，审核修改后再发送。")}</p>
                    </div>
                    <Switch checked={copilotEnabled} onChange={setCopilotEnabled} />
                  </div>

                  <div className="ai-switch-row">
                    <div>
                      <strong>{tr("Bật AI tự động trả lời khách (Auto-reply)", "启用 AI 自动回复客户")}</strong>
                      <p className="page-note">{tr("Khi khách nhắn mới, hệ thống tự trả lời bằng AI. Khi nhân viên nhắn lại hoặc khách gọi người thật, AI tự dừng cho hội thoại đó.", "客户发消息时后台自动回复。客服介入回复或客户要求人工时，该会话自动关闭 AI。")}</p>
                    </div>
                    <Switch
                      checked={autoReplyEnabled}
                      onChange={(checked) => {
                        setAutoReplyEnabled(checked);
                        if (!checked) setAutoReplyAllChats(false);
                      }}
                    />
                  </div>

                  <div className="ai-switch-row">
                    <div>
                      <strong>{tr("Bật AI cho mọi chat (kể cả khách chưa đối chiếu)", "为所有对话启用 AI（含未核验客户）")}</strong>
                      <p className="page-note">
                        {tr(
                          "Tự động trả lời 100% hội thoại ở mọi kênh & mọi hậu đài, bao gồm cả khách nhập sai / chưa đối chiếu được tài khoản. Vẫn tự nhường khi nhân viên nhắn lại hoặc khách đòi gặp người thật.",
                          "为全渠道及全站点 100% 对话自动回复，包含未核验账号或访客。客服回复或客户要求转人工时仍会自动交接。",
                        )}
                      </p>
                    </div>
                    <Switch
                      checked={autoReplyAllChats}
                      onChange={(checked) => {
                        setAutoReplyAllChats(checked);
                        if (checked) {
                          setEnabled(true);
                          setAutoReplyEnabled(true);
                        }
                      }}
                    />
                  </div>

                  <Divider />

                  <div className="ai-form-grid">
                    <Form.Item
                      label={tr("Kênh AI tự động trả lời", "自动回复渠道")}
                      extra={autoReplyAllChats ? tr("Đang bật chế độ mọi chat — áp dụng toàn bộ kênh.", "已开启全对话模式 — 适用于全部渠道。") : undefined}
                    >
                      <Checkbox.Group
                        disabled={!props.canWrite || autoReplyAllChats}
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
                      extra={autoReplyAllChats ? tr("Đang bật chế độ mọi chat — áp dụng mọi hậu đài.", "已开启全对话模式 — 适用于全部站点。") : undefined}
                    >
                      <Select
                        mode="multiple"
                        allowClear
                        disabled={!props.canWrite || autoReplyAllChats}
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
                    <Form.Item label={tr("Timeout phản hồi (ms)", "响应超时（ms）")}>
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
                    <Space wrap>
                      <Button type="primary" loading={saving} onClick={() => void saveConfig()}>
                        {tr("Lưu cấu hình", "保存配置")}
                      </Button>
                      <Popconfirm
                        title={tr("Bật lại AI cho toàn bộ hội thoại đang mở (kể cả các chat trước đó đã tạm tắt AI)?", "为所有进行中的会话重新开启 AI（包含此前已暂停 AI 的会话）？")}
                        okText={tr("Bật lại ngay", "立即开启")}
                        cancelText={tr("Hủy", "取消")}
                        onConfirm={() => void enableAllOpenChats()}
                      >
                        <Button icon={<RobotOutlined />} loading={enablingAllChats}>
                          {tr("Bật lại AI cho mọi chat đang mở", "为所有进行中对话重开 AI")}
                        </Button>
                      </Popconfirm>
                    </Space>
                  ) : null}
                </Form>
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
                        'Gửi thử 1 tin nhắn khách (ví dụ: "Alo em, anh nhận được SMS", "Em là BOT à?") để kiểm tra câu trả lời AI và đo chính xác số token tiêu thụ.',
                        '发送一条模拟客户消息（如“Alo em, anh nhận được SMS”），测试 AI 回复并实时查看精确 Token 消耗。',
                      )}
                    </p>
                  ) : null}
                  {testTurns.map((turn) => (
                    <div key={turn.id} className="ai-sandbox__turn">
                      <div className="chat-bubble chat-bubble--customer">
                        <p>{turn.query}</p>
                      </div>
                      <div className="chat-bubble chat-bubble--bot">
                        <span className="chat-who">{tr("Trợ lý AI", "AI 助手")}</span>
                        <ChatMarkdownText text={turn.answer} />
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

                <Form className="chat-compose" onFinish={() => void sendTestChat()}>
                  <Input
                    disabled={!props.canWrite || sendingTest}
                    value={testQuery}
                    placeholder={tr("Nhập câu hỏi khách để thử Trợ lý AI...", "输入客户消息测试 AI 助手...")}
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

      {/* Modal 2 cột Xem / Thêm / Sửa Knowledge Item (Question / Alias / Content dạng văn bản) */}
      <KnowledgeItemModal
        open={modalOpen}
        editingId={editingId}
        canWrite={props.canWrite}
        saving={itemBusy}
        categories={categories}
        category={itemCategory}
        question={itemQuestion}
        alias={itemAlias}
        content={itemContent}
        enabled={itemEnabled}
        onChangeCategory={setItemCategory}
        onChangeQuestion={setItemQuestion}
        onChangeAlias={setItemAlias}
        onChangeContent={setItemContent}
        onChangeEnabled={setItemEnabled}
        onClose={() => setModalOpen(false)}
        onSave={saveModalItem}
        onDelete={removeItem}
      />

      {/* Modal System Prompt (hiển thị & chỉnh sửa như văn bản) */}
      <Modal
        className="qa-doc-modal"
        open={promptModalOpen}
        centered
        destroyOnHidden
        width="min(960px, calc(100vw - 32px))"
        title={
          <div className="qa-hero-header">
            <div className="qa-hero-header__icon">
              <EditOutlined />
            </div>
            <div className="qa-hero-header__text">
              <div className="qa-hero-header__title">
                {tr("System Prompt — Văn phong ABCVIP AI", "System Prompt — ABCVIP AI 风格设定")}
              </div>
              <div className="qa-hero-header__sub">
                {tr(
                  "Chỉnh sửa hướng dẫn vai trò, giọng điệu và quy tắc xử lý dưới dạng văn bản (lưu bản mẫu tại CMS — sau khi sửa, bấm Sao chép .md để cập nhật sang ABCVIP AI nếu cần áp dụng ngay).",
                  "以文档方式编辑角色、语气和处理规范（仅保存于 CMS 模板，修改后请点击复制 .md 同步至 ABCVIP AI 配置）。",
                )}
              </div>
            </div>
          </div>
        }
        onCancel={() => setPromptModalOpen(false)}
        footer={
          <div className="qa-modal-footer">
            <Space wrap>
              <Button
                icon={<CopyOutlined />}
                onClick={() => void copyText(systemPrompt, tr("Đã sao chép System Prompt.", "已复制 System Prompt。"))}
              >
                {tr("Sao chép .md", "复制 .md")}
              </Button>
              <Button
                icon={<DownloadOutlined />}
                href={toApiUrl("/api/v1/admin/dify/knowledge/export?format=prompt")}
              >
                {tr("Tải .md", "下载 .md")}
              </Button>
            </Space>
            <Space>
              <Button onClick={() => setPromptModalOpen(false)}>{tr("Đóng", "关闭")}</Button>
              {props.canWrite ? (
                <Button type="primary" icon={<SaveOutlined />} loading={savingPrompt} onClick={() => void saveSystemPrompt()}>
                  {tr("Lưu Prompt", "保存 Prompt")}
                </Button>
              ) : null}
            </Space>
          </div>
        }
      >
        <div className="qa-doc-modal__body">
          <RichDocEditor
            value={systemPrompt}
            onChange={setSystemPrompt}
            disabled={!props.canWrite}
            minHeight={420}
            maxHeight={520}
            placeholder={tr("Nhập hướng dẫn cho Trợ lý AI...", "输入 AI 助手指引...")}
          />
        </div>
      </Modal>

      {/* Modal Xem tài liệu tổng hợp (mặc định hiển thị như văn bản, có nút chuyển xem .md) */}
      <Modal
        className="qa-doc-modal"
        open={mdModalOpen}
        centered
        destroyOnHidden
        width="min(980px, calc(100vw - 32px))"
        title={
          <div className="qa-hero-header">
            <div className="qa-hero-header__icon">
              <FileTextOutlined />
            </div>
            <div className="qa-hero-header__text">
              <div className="qa-hero-header__title">
                {tr("Tài liệu kiến thức AI tổng hợp", "AI 汇总知识文档")}
              </div>
              <div className="qa-hero-header__sub">
                {tr(
                  `Tổng hợp từ ${activeCount} mục đang bật (${(knowledge?.knowledge_content.length ?? 0).toLocaleString("vi-VN")} ký tự · tự xuất chuẩn .md khi tải hoặc đồng bộ)`,
                  `由 ${activeCount} 条启用内容汇总（${(knowledge?.knowledge_content.length ?? 0).toLocaleString("vi-VN")} 字符 · 下载或同步时自动输出标准 .md）`,
                )}
              </div>
            </div>
            <div className="qa-hero-header__extra">
              <div className="qa-mode-switch" role="group" aria-label={tr("Chế độ xem tài liệu", "文档视图模式")}>
                <button
                  type="button"
                  className={`qa-mode-switch__btn${docViewMode === "doc" ? " is-active" : ""}`}
                  onClick={() => setDocViewMode("doc")}
                >
                  <FileTextOutlined /> {tr("Văn bản", "文档")}
                </button>
                <button
                  type="button"
                  className={`qa-mode-switch__btn${docViewMode === "md" ? " is-active" : ""}`}
                  onClick={() => setDocViewMode("md")}
                >
                  <FileMarkdownOutlined /> .md
                </button>
              </div>
            </div>
          </div>
        }
        onCancel={() => setMdModalOpen(false)}
        footer={
          <div className="qa-modal-footer">
            <Space wrap>
              <Button
                icon={<CopyOutlined />}
                onClick={() => void copyText(knowledge?.knowledge_content ?? "", tr("Đã sao chép nội dung .md.", "已复制 .md 内容。"))}
              >
                {tr("Sao chép .md", "复制 .md")}
              </Button>
              <Button
                type="primary"
                icon={<DownloadOutlined />}
                href={toApiUrl("/api/v1/admin/dify/knowledge/export?format=md")}
              >
                {tr("Tải knowledge-base.md", "下载 knowledge-base.md")}
              </Button>
            </Space>
            <Button onClick={() => setMdModalOpen(false)}>{tr("Đóng", "关闭")}</Button>
          </div>
        }
      >
        <div className="qa-doc-modal__body">
          {docViewMode === "doc" ? (
            <div className="ai-doc-reader">
              {items
                .filter((item) => item.enabled)
                .map((item, idx) => (
                  <article key={item.id} className="ai-doc-section">
                    <div className="ai-doc-section__head">
                      <span className="ai-doc-section__num">{idx + 1}</span>
                      <div className="ai-doc-section__title-wrap">
                        <h4 className="ai-doc-section__title">{item.question}</h4>
                        {item.category ? <Tag style={{ margin: 0 }}>{item.category}</Tag> : null}
                      </div>
                    </div>
                    {item.alias.length > 0 ? (
                      <div className="ai-doc-section__aliases">
                        <span className="ai-doc-section__label">{tr("Câu hỏi tương tự:", "常见问法：")}</span>
                        {item.alias.map((a) => (
                          <Tag key={a} color="blue" style={{ margin: 0 }}>
                            {a}
                          </Tag>
                        ))}
                      </div>
                    ) : null}
                    <div
                      className="ai-doc-section__content rich-doc-prose"
                      dangerouslySetInnerHTML={{ __html: markdownToRichHtml(item.content) }}
                    />
                  </article>
                ))}
            </div>
          ) : (
            <pre className="ai-md-snippet ai-md-snippet--full">{knowledge?.knowledge_content ?? ""}</pre>
          )}
        </div>
      </Modal>
    </section>
  );
}
