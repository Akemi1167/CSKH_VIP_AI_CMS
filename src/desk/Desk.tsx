import { AppstoreOutlined, AuditOutlined, BarChartOutlined, BookOutlined, CheckSquareOutlined, ClockCircleOutlined, CommentOutlined, FundOutlined, GiftOutlined, GlobalOutlined, HistoryOutlined, KeyOutlined, LayoutOutlined, LeftOutlined, LogoutOutlined, MailOutlined, MessageOutlined, PhoneOutlined, PictureOutlined, RobotOutlined, SafetyCertificateOutlined, SearchOutlined, SendOutlined, SettingOutlined, ShareAltOutlined, ShopOutlined, TeamOutlined, ThunderboltOutlined, UnorderedListOutlined, UserOutlined } from "@ant-design/icons";
import { Button, ConfigProvider, Input, Modal, Space, Spin, Switch } from "antd";
import zhCN from "antd/locale/zh_CN";
import viVN from "antd/locale/vi_VN";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { ApiError, api, probe, setCsrfToken, toApiUrl } from "../api.ts";
import { ChunkBoundary, isMissingChunk, reloadForNewBuild } from "../chunk.tsx";
import { roleName } from "../copy.ts";
import type { UserProfile } from "../types.ts";
import { ErrorAlert } from "../ui.tsx";
import { toastOk } from "../toast.tsx";
import { UiFrame } from "../uiFrame.tsx";
import { ChatDock } from "./ChatDock.tsx";
import { UploadBar } from "./UploadBar.tsx";
import { PasswordDialog } from "./PasswordDialog.tsx";
import { armAlertSound, askChatNotification, setDeskChromeTitle, startInboxWatch, stopInboxWatch, useInboxUnread, useVerifyUnread } from "./inboxWatch.ts";
import { DESK_TEXT, LangSwitch, deskLang, pageLabel, useDeskLang } from "./language.tsx";
import { ThemeSwitch } from "./ThemeSwitch.tsx";
import { deskPath, deskTitle, pageFromPath, rememberPage, type DeskPage } from "./routes.ts";

function screen<P extends object>(load: () => Promise<ComponentType<P>>) {
  return lazy(() =>
    load()
      .then((component) => ({ default: component }))
      .catch((error: unknown) => {
        if (isMissingChunk(error) && reloadForNewBuild()) {
          return new Promise(() => undefined);
        }
        throw error;
      }),
  );
}

const CareHome = screen(() => import("./CareDesk.tsx").then((module) => module.CareHome));
const ContactBoard = screen(() => import("./CareDesk.tsx").then((module) => module.ContactBoard));
const CareHistoryBoard = screen(() => import("./CareDesk.tsx").then((module) => module.CareHistoryBoard));
const PersonalReportBoard = screen(() => import("./CareDesk.tsx").then((module) => module.PersonalReportBoard));
const CampaignBoard = screen(() => import("./CampaignBoard.tsx").then((module) => module.CampaignBoard));
const CustomerBoard = screen(() => import("./CustomerBoard.tsx").then((module) => module.CustomerBoard));
const ChatIdleBoard = screen(() => import("./ChatIdleBoard.tsx").then((module) => module.ChatIdleBoard));
const EmbedBoard = screen(() => import("./EmbedBoard.tsx").then((module) => module.EmbedBoard));
const HomeBoard = screen(() => import("./HomeBoard.tsx").then((module) => module.HomeBoard));
const DataBoard = screen(() => import("./DataBoard.tsx").then((module) => module.DataBoard));
const JournalBoard = screen(() => import("./JournalBoard.tsx").then((module) => module.JournalBoard));
const QueueBoard = screen(() => import("./QueueBoard.tsx").then((module) => module.QueueBoard));
const VerifyBoard = screen(() => import("./VerifyBoard.tsx").then((module) => module.VerifyBoard));
const RateLimitBoard = screen(() => import("./RateLimitBoard.tsx").then((module) => module.RateLimitBoard));
const SpamBoard = screen(() => import("./SpamBoard.tsx").then((module) => module.SpamBoard));
const RewardBoard = screen(() => import("./RewardBoard.tsx").then((module) => module.RewardBoard));
const EffectBoard = screen(() => import("./EffectBoard.tsx").then((module) => module.EffectBoard));
const OutreachBoard = screen(() => import("./OutreachBoard.tsx").then((module) => module.OutreachBoard));
const MemberWorkBoard = screen(() => import("./MemberWorkBoard.tsx").then((module) => module.MemberWorkBoard));
const ShiftBoard = screen(() => import("./ShiftBoard.tsx").then((module) => module.ShiftBoard));
const VoiceReviewBoard = screen(() => import("./VoiceReviewBoard.tsx").then((module) => module.VoiceReviewBoard));
const StationBoard = screen(() => import("./StationBoard.tsx").then((module) => module.StationBoard));
const StationSmsBoard = screen(() => import("./StationSmsBoard.tsx").then((module) => module.StationSmsBoard));
const ProviderHistoryBoard = screen(() => import("./ProviderHistoryBoard.tsx").then((module) => module.ProviderHistoryBoard));
const VoiceBoard = screen(() => import("./VoiceBoard.tsx").then((module) => module.VoiceBoard));
const VoiceCallBoard = screen(() => import("./VoiceCallBoard.tsx").then((module) => module.VoiceCallBoard));
const HangupSmsBoard = screen(() => import("./HangupSmsBoard.tsx").then((module) => module.HangupSmsBoard));
const TelegramBoard = screen(() => import("./TelegramBoard.tsx").then((module) => module.TelegramBoard));
const TelegramContactsBoard = screen(() => import("./TelegramContactsBoard.tsx").then((module) => module.TelegramContactsBoard));
const DifyBoard = screen(() => import("./DifyBoard.tsx").then((module) => module.DifyBoard));
const AiUsageBoard = screen(() => import("./AiUsageBoard.tsx").then((module) => module.AiUsageBoard));
const WorkBoard = screen(() => import("./WorkBoard.tsx").then((module) => module.WorkBoard));
const ScheduleBoard = screen(() => import("./ScheduleBoard.tsx").then((module) => module.ScheduleBoard));
const StaffBoard = screen(() => import("./StaffBoard.tsx").then((module) => module.StaffBoard));
const MediaBoard = screen(() => import("./MediaBoard.tsx").then((module) => module.MediaBoard));

type NavLeaf = { kind: "leaf"; id: DeskPage; label: string; icon: ReactNode };
type NavGroup = { label?: string; items: NavLeaf[] };
type NavBranch = { kind: "branch"; id: string; label: string; panelTitle: string; icon: ReactNode; groups: NavGroup[] };
type NavNode = NavLeaf | NavBranch;
type MenuSection = { id: string; label: string; items: NavNode[] };

type Health = "ok" | "degraded" | "offline";

export function Desk(props: {
  user: UserProfile;
  onLoggedOut: (notice?: string) => void;
  onMfaSetup: () => void;
}) {
  const [profile, setProfile] = useState(props.user);
  const [avatarTick, setAvatarTick] = useState(0);
  const avatarRef = useRef<HTMLInputElement>(null);
  const [health, setHealth] = useState<Health>("ok");
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [keyword, setKeyword] = useState("");
  const [scheduleDirty, setScheduleDirty] = useState(false);
  const [pendingPage, setPendingPage] = useState<DeskPage | null>(null);
  const canReadStaff = profile.permissions.includes("staff:read");
  const canWriteStaff = profile.permissions.includes("staff:write");
  const canReadSchedule = profile.permissions.includes("schedule:read");
  const canWriteSchedule = profile.permissions.includes("schedule:write");
  const canReadCustomers = profile.permissions.includes("customers:read");
  const canImportCustomers = profile.permissions.includes("customers:import");
  const canReadAudit = profile.permissions.includes("audit:read");
  const canReadSettings = profile.permissions.includes("settings:read");
  const canWriteSettings = profile.permissions.includes("settings:write");
  const canManageTelegram = profile.permissions.includes("telegram:manage");
  const canReadTasks = profile.permissions.includes("tasks:read_own");
  const canReadAllTasks = profile.permissions.includes("tasks:read");
  const canReadTeamTasks = profile.permissions.includes("tasks:read_team") && !canReadAllTasks;
  const canUpdateTasks = profile.permissions.includes("tasks:update_own");
  const canReadQueue = profile.permissions.includes("queues:read");
  const canAssign = profile.permissions.includes("tasks:assign");
  const canTransfer = profile.permissions.includes("tasks:transfer") && (canReadAllTasks || canReadTeamTasks);
  const canRevokeCare = profile.permissions.includes("care:revoke");
  const canEditPromotion = profile.roles.includes("team_lead") || profile.roles.includes("admin");
  const canReadCampaigns = profile.permissions.includes("campaigns:read");
  const canCreateCampaigns = profile.permissions.includes("campaigns:create");
  const canValidateCampaigns = profile.permissions.includes("campaigns:validate");
  const canLaunchCampaigns = profile.permissions.includes("campaigns:launch");
  const canManageCampaigns = profile.permissions.includes("campaigns:manage");
  const canReportCampaigns = profile.permissions.includes("campaigns:report");
  const canReviewRecordings = profile.permissions.includes("recordings:review");
  const canApproveRewards = profile.permissions.includes("rewards:approve");
  const [accepting, setAccepting] = useState(profile.accepting_work);
  const [acceptingBusy, setAcceptingBusy] = useState(false);
  const lang = useDeskLang();
  const [page, setPage] = useState<DeskPage>(() => pageFromPath() ?? "overview");
  const [panelBranchId, setPanelBranchId] = useState<string | null>(null);
  const pageRef = useRef(page);
  const dirtyRef = useRef(false);
  const openPageRef = useRef<(next: DeskPage) => void>(() => undefined);
  pageRef.current = page;
  const unread = useInboxUnread();
  const verifyUnread = useVerifyUnread();
  const endSession = useCallback(
    (notice?: string) => {
      props.onLoggedOut(notice ?? DESK_TEXT.sessionEnded[lang]);
    },
    [lang, props.onLoggedOut],
  );
  const onScheduleDirty = useCallback((dirty: boolean) => {
    dirtyRef.current = dirty;
    setScheduleDirty(dirty);
  }, []);
  useEffect(() => {
    if (!pageFromPath()) {
      rememberPage(pageRef.current, "replace");
    }
    const onPop = () => {
      const found = pageFromPath();
      const next = found ?? "overview";
      if (!found) {
        rememberPage("overview", "replace");
      }
      if (pageRef.current === "schedule" && dirtyRef.current && next !== "schedule") {
        rememberPage("schedule", "push");
        setPendingPage(next);
        return;
      }
      setPage(next);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    setDeskChromeTitle(deskTitle(page));
  }, [lang, page]);
  useEffect(() => {
    if (!canReadTasks) {
      return;
    }
    startInboxWatch(canReadAllTasks ? "staff" : canReadTeamTasks ? "team" : "own");
    const arm = () => armAlertSound();
    const openInbox = () => openPageRef.current("inbox");
    const openVerify = () => openPageRef.current("verify");
    window.addEventListener("pointerdown", arm);
    window.addEventListener("keydown", arm);
    window.addEventListener("cskh-open-inbox", openInbox);
    window.addEventListener("cskh-open-verify", openVerify);
    return () => {
      window.removeEventListener("pointerdown", arm);
      window.removeEventListener("keydown", arm);
      window.removeEventListener("cskh-open-inbox", openInbox);
      window.removeEventListener("cskh-open-verify", openVerify);
      stopInboxWatch();
    };
  }, [canReadAllTasks, canReadTasks, canReadTeamTasks]);
  const menus = useMemo(() => {
    const care: NavLeaf[] = [{ kind: "leaf", id: "overview", label: pageLabel("overview"), icon: <AppstoreOutlined /> }];
    if (canReadCustomers) {
      care.push({ kind: "leaf", id: "customers", label: pageLabel("customers"), icon: <UserOutlined /> });
    }
    if (canReadAllTasks || canReadTeamTasks) {
      care.push({ kind: "leaf", id: "verify", label: pageLabel("verify"), icon: <CheckSquareOutlined /> });
    }
    if (canReadTasks) {
      care.push({ kind: "leaf", id: "inbox", label: pageLabel("inbox"), icon: <MailOutlined /> });
      care.push({ kind: "leaf", id: "contacts", label: pageLabel("contacts"), icon: <PhoneOutlined /> });
      care.push({ kind: "leaf", id: "tasks", label: pageLabel("tasks"), icon: <CheckSquareOutlined /> });
    }
    if (canReadCustomers || canReadTasks) {
      care.push({ kind: "leaf", id: "history", label: pageLabel("history"), icon: <HistoryOutlined /> });
      care.push({ kind: "leaf", id: "personal", label: pageLabel("personal"), icon: <BarChartOutlined /> });
    }
    const settings: NavLeaf[] = [];
    const sms: NavLeaf[] = [];
    const voice: NavLeaf[] = [];
    if (canReadCampaigns) {
      sms.push({ kind: "leaf", id: "stationSms", label: pageLabel("stationSms"), icon: <CommentOutlined /> });
      sms.push({ kind: "leaf", id: "smsHistory", label: pageLabel("smsHistory"), icon: <HistoryOutlined /> });
      voice.push({ kind: "leaf", id: "callTasks", label: pageLabel("callTasks"), icon: <PhoneOutlined /> });
      voice.push({ kind: "leaf", id: "voice", label: pageLabel("voice"), icon: <PhoneOutlined /> });
      voice.push({ kind: "leaf", id: "voiceHistory", label: pageLabel("voiceHistory"), icon: <HistoryOutlined /> });
    }
    if (canReviewRecordings) {
      voice.push({ kind: "leaf", id: "voiceReview", label: pageLabel("voiceReview"), icon: <AuditOutlined /> });
    }
    if (canReadSettings) {
      settings.push({ kind: "leaf", id: "rateLimit", label: pageLabel("rateLimit"), icon: <GlobalOutlined /> });
      settings.push({ kind: "leaf", id: "chatSpam", label: pageLabel("chatSpam"), icon: <SafetyCertificateOutlined /> });
      settings.push({ kind: "leaf", id: "chatIdle", label: pageLabel("chatIdle"), icon: <ClockCircleOutlined /> });
      settings.push({ kind: "leaf", id: "voiceLimit", label: pageLabel("voiceLimit"), icon: <PhoneOutlined /> });
      settings.push({ kind: "leaf", id: "hangupSms", label: pageLabel("hangupSms"), icon: <CommentOutlined /> });
      settings.push({ kind: "leaf", id: "embed", label: pageLabel("embed"), icon: <MessageOutlined /> });
      settings.push({ kind: "leaf", id: "home", label: pageLabel("home"), icon: <LayoutOutlined /> });
      settings.push({ kind: "leaf", id: "dify", label: pageLabel("dify"), icon: <RobotOutlined /> });
    }
    if (canManageTelegram) {
      settings.push({ kind: "leaf", id: "telegram", label: pageLabel("telegram"), icon: <SendOutlined /> });
      settings.push({ kind: "leaf", id: "telegramContacts", label: pageLabel("telegramContacts"), icon: <SendOutlined /> });
    }
    const extras: NavLeaf[] = [];
    if (canReadSchedule) {
      extras.push({ kind: "leaf", id: "schedule", label: pageLabel("schedule"), icon: <ClockCircleOutlined /> });
    }
    if (canReadCampaigns) {
      extras.push({ kind: "leaf", id: "campaigns", label: pageLabel("campaigns"), icon: <MailOutlined /> });
    }
    if (canReadStaff) {
      extras.push({ kind: "leaf", id: "memberWork", label: pageLabel("memberWork"), icon: <FundOutlined /> });
    }
    if (canReportCampaigns) {
      extras.push({ kind: "leaf", id: "shift", label: pageLabel("shift"), icon: <FundOutlined /> });
      extras.push({ kind: "leaf", id: "effect", label: pageLabel("effect"), icon: <FundOutlined /> });
      extras.push({ kind: "leaf", id: "outreach", label: pageLabel("outreach"), icon: <PhoneOutlined /> });
    }
    if (canReadSettings || canReportCampaigns) {
      extras.push({ kind: "leaf", id: "aiUsage", label: pageLabel("aiUsage"), icon: <ThunderboltOutlined /> });
    }
    if (canApproveRewards) {
      extras.push({ kind: "leaf", id: "rewards", label: pageLabel("rewards"), icon: <GiftOutlined /> });
    }
    const settingsGroups: NavGroup[] = [];
    if (settings.length > 0) {
      settingsGroups.push({ label: DESK_TEXT.systemGroup[lang], items: settings });
    }
    if (extras.length > 0) {
      settingsGroups.push({ label: DESK_TEXT.otherGroup[lang], items: extras });
    }
    const sections: MenuSection[] = [{ id: "operate", label: DESK_TEXT.operate[lang], items: care }];
    if (sms.length > 0) {
      sections.push({ id: "sms", label: DESK_TEXT.sms[lang], items: sms });
    }
    if (voice.length > 0) {
      sections.push({ id: "voice", label: DESK_TEXT.voice[lang], items: voice });
    }
    const central: NavLeaf[] = [];
    if (canReadSettings) {
      central.push({ kind: "leaf", id: "stations", label: pageLabel("stations"), icon: <ShopOutlined /> });
      central.push({ kind: "leaf", id: "media", label: pageLabel("media"), icon: <PictureOutlined /> });
    }
    if (canReadCustomers) {
      central.push({ kind: "leaf", id: "warehouse", label: pageLabel("warehouse"), icon: <BookOutlined /> });
      central.push({ kind: "leaf", id: "distribute", label: pageLabel("distribute"), icon: <ShareAltOutlined /> });
    }
    if (canReadStaff) {
      central.push({ kind: "leaf", id: "staff", label: pageLabel("staff"), icon: <TeamOutlined /> });
    }
    if (canReadQueue) {
      central.push({ kind: "leaf", id: "queue", label: pageLabel("queue"), icon: <UnorderedListOutlined /> });
    }
    if (central.length > 0) {
      sections.push({ id: "central", label: DESK_TEXT.central[lang], items: central });
    }
    if (canReadAudit) {
      sections.push({ id: "other", label: DESK_TEXT.other[lang], items: [{ kind: "leaf", id: "journal", label: pageLabel("journal"), icon: <AuditOutlined /> }] });
    }
    if (settingsGroups.length > 0) {
      sections.push({
        id: "settings",
        label: DESK_TEXT.settings[lang],
        items: [{ kind: "branch", id: "settings", label: DESK_TEXT.settings[lang], panelTitle: canReadSettings ? DESK_TEXT.settingsSystem[lang] : DESK_TEXT.settings[lang], icon: <SettingOutlined />, groups: settingsGroups }],
      });
    }
    const query = keyword.trim().toLocaleLowerCase(lang === "zh" ? "zh-CN" : "vi");
    return { sections: filterSections(sections, query), query, allowed: leafPages(sections) };
  }, [canApproveRewards, canManageTelegram, canReadAllTasks, canReadAudit, canReadCampaigns, canReadCustomers, canReadQueue, canReadSchedule, canReadSettings, canReadStaff, canReadTasks, canReadTeamTasks, canReportCampaigns, canReviewRecordings, keyword, lang]);

  function showPage(next: DeskPage, mode: "push" | "replace" = "push") {
    rememberPage(next, mode);
    setPage(next);
  }

  function openPage(next: DeskPage) {
    if (next === page) {
      return;
    }
    if (page === "schedule" && scheduleDirty) {
      setPendingPage(next);
      return;
    }
    showPage(next);
  }
  openPageRef.current = openPage;

  const restoredPanel = useRef(false);
  useEffect(() => {
    if (menus.allowed.includes(page)) {
      return;
    }
    showPage("overview", "replace");
  }, [menus.allowed, page]);
  useEffect(() => {
    if (restoredPanel.current) {
      return;
    }
    restoredPanel.current = true;
    for (const section of menus.sections) {
      for (const item of section.items) {
        if (item.kind === "branch" && containsPage([item], pageRef.current)) {
          setPanelBranchId(item.id);
          return;
        }
      }
    }
  }, [menus.sections]);

  function openLeaf(next: DeskPage) {
    if (next === "inbox") {
      askChatNotification();
      armAlertSound();
    }
    setPanelBranchId(null);
    openPage(next);
  }

  function openBranch(branch: NavBranch) {
    setPanelBranchId(branch.id);
    const pages = branch.groups.flatMap((group) => group.items);
    if (!pages.some((child) => child.id === page)) {
      const first = pages[0];
      if (first) {
        openPage(first.id);
      }
    }
  }

  const panel = findBranch(
    menus.sections.flatMap((section) => section.items),
    panelBranchId,
  );

  const healthText = health === "ok" ? DESK_TEXT.ready[lang] : health === "degraded" ? DESK_TEXT.degraded[lang] : DESK_TEXT.offline[lang];
  const initial = (profile.display_name || profile.username || "C").charAt(0).toUpperCase();
  const roleLine = useMemo(() => profile.roles.map((code) => roleName(code)).join(", "), [lang, profile.roles]);

  useEffect(() => {
    let timer = 0;
    let ignore = false;
    async function check() {
      const [live, ready] = await Promise.all([probe("/health"), probe("/ready")]);
      if (ignore) {
        return;
      }
      if (live === "offline") {
        setHealth("offline");
      } else if (ready !== "ok") {
        setHealth("degraded");
      } else {
        setHealth("ok");
      }
    }
    void check();
    timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void check();
      }
    }, 20000);
    return () => {
      ignore = true;
      window.clearInterval(timer);
    };
  }, []);

  async function uploadAvatar(file: File | undefined) {
    if (!file) {
      return;
    }
    const allowed = file.type === "image/png" || file.type === "image/jpeg" || file.type === "image/webp";
    if (!allowed || file.size > 512 * 1024) {
      setError(new ApiError(400, "validation_error", DESK_TEXT.avatarError[deskLang()], ""));
      return;
    }
    setError(null);
    try {
      const body = new FormData();
      body.append("file", file);
      await api("/api/v1/staff/avatar", { method: "PUT", body });
      setProfile((current) => ({ ...current, has_avatar: true }));
      setAvatarTick(Date.now());
      toastOk(deskLang() === "zh" ? "已更新头像。" : "Đã cập nhật ảnh đại diện.");
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", DESK_TEXT.avatarError[deskLang()], "");
      if (problem.status === 401) {
        props.onLoggedOut(DESK_TEXT.sessionEnded[lang]);
        return;
      }
      if (problem.code === "mfa_setup_required") {
        props.onMfaSetup();
        return;
      }
      setError(problem);
    }
  }

  async function setAvailability(next: boolean) {
    setAcceptingBusy(true);
    setError(null);
    try {
      const saved = await api<{ accepting_work: boolean }>("/api/v1/staff/availability", { method: "PUT", body: { accepting_work: next } });
      setAccepting(saved.accepting_work);
      setProfile((current) => ({ ...current, accepting_work: saved.accepting_work }));
      toastOk(saved.accepting_work ? (deskLang() === "zh" ? "已开始接单。" : "Đã bật nhận việc.") : deskLang() === "zh" ? "已暂停接单。" : "Đã tắt nhận việc.");
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", DESK_TEXT.availabilityError[lang], "");
      if (problem.status === 401) {
        props.onLoggedOut(DESK_TEXT.sessionEnded[lang]);
        return;
      }
      if (problem.code === "mfa_setup_required") {
        props.onMfaSetup();
        return;
      }
      setError(problem);
    } finally {
      setAcceptingBusy(false);
    }
  }

  async function logout() {
    setLeaving(true);
    setError(null);
    try {
      await api("/api/v1/auth/logout", { method: "POST" });
      setCsrfToken("");
      props.onLoggedOut();
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;
      if (apiError?.status === 401) {
        props.onLoggedOut();
        return;
      }
      setError(apiError ?? new ApiError(0, "network", DESK_TEXT.logoutError[lang], ""));
      setLeaving(false);
    }
  }

  return (
    <UiFrame>
    <ConfigProvider locale={lang === "zh" ? zhCN : viVN}>
    <div className="app-shell">
      <aside className="app-sidebar">
        <div className="app-sidebar__brand">
          <strong className="brand-word">CSKH VIP</strong>
          <div className="brand-tools">
            <LangSwitch />
            <ThemeSwitch />
          </div>
          <p>{DESK_TEXT.console[lang]}</p>
          <p className="system-line">
            <span className={health === "ok" ? "system-dot" : `system-dot system-dot--${health}`} aria-hidden="true" />
            {healthText}
          </p>
        </div>
        <div className="app-sidebar__search">
          <Input allowClear size="small" placeholder={DESK_TEXT.search[lang]} prefix={<SearchOutlined />} value={keyword} onChange={(event) => setKeyword(event.target.value)} />
        </div>
        <nav className="app-sidebar__nav">
          {menus.sections.map((section) => (
            <MenuGroup key={section.id} title={section.label} items={section.items} page={page} panelId={panel?.id ?? null} unread={section.id === "operate" ? unread.count : 0} verifyUnread={section.id === "operate" ? verifyUnread.count : 0} onLeaf={openLeaf} onBranch={openBranch} />
          ))}
        </nav>
        <div className="app-sidebar__footer">
          <div className="sidebar-user">
            <button type="button" className="sidebar-user__avatar" title={DESK_TEXT.avatar[lang]} onClick={() => avatarRef.current?.click()}>
              {profile.has_avatar ? <img src={`${toApiUrl(`/api/v1/public/staff/${profile.id}/avatar`)}?v=${avatarTick}`} alt="" /> : initial}
            </button>
            <input
              ref={avatarRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                void uploadAvatar(file);
              }}
            />
            <div className="sidebar-user__meta">
              <p className="sidebar-user__name">{profile.display_name}</p>
              <p className="sidebar-user__role">{roleLine || profile.username}</p>
              <p className="sidebar-user__role">
                <Switch size="small" checked={accepting} loading={acceptingBusy} onChange={(checked) => void setAvailability(checked)} /> {accepting ? DESK_TEXT.accepting[lang] : DESK_TEXT.paused[lang]}
              </p>
            </div>
            <button type="button" className="sidebar-user__logout" title={DESK_TEXT.password[lang]} onClick={() => setPasswordOpen(true)}>
              <KeyOutlined />
            </button>
            <button type="button" className="sidebar-user__logout" title={DESK_TEXT.logout[lang]} disabled={leaving} onClick={() => void logout()}>
              <LogoutOutlined />
            </button>
          </div>
          <p className="sidebar-copy">© {new Date().getFullYear()} CSKH VIP CMS</p>
        </div>
      </aside>
      {panel ? <SubPanel branch={panel} page={page} onOpen={openPage} onClose={() => setPanelBranchId(null)} /> : null}
      {canReadTasks ? (
        <ChatDock
          page={page}
          scope={canReadAllTasks ? "staff" : canReadTeamTasks ? "team" : "own"}
          canUpdate={canUpdateTasks}
          canManageAny={canReadAllTasks}
          canEditPromotion={canEditPromotion}
          selfId={profile.id}
          onUnauthorized={endSession}
          onMfaSetup={props.onMfaSetup}
        />
      ) : null}
      <main className="app-main bg-grid">
        <div className="app-main__inner">
          <div className={accepting ? "availability" : "availability availability--paused"}>
            <Switch checked={accepting} loading={acceptingBusy} onChange={(checked) => void setAvailability(checked)} />
            <div>
              <strong>{accepting ? DESK_TEXT.accepting[lang] : DESK_TEXT.paused[lang]}</strong>
              <p>{accepting ? DESK_TEXT.acceptingHint[lang] : DESK_TEXT.pausedHint[lang]}</p>
            </div>
          </div>
          <ErrorAlert error={error} />
          <ChunkBoundary resetKey={page}>
          <Suspense fallback={<div className="page-loading"><Spin /></div>}>
          {page === "overview" ? (
            <CareHome canReadTasks={canReadTasks} canReport={canReadCustomers || canReadTasks} onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} />
          ) : null}
          {page === "inbox" && canReadTasks ? (
            <WorkBoard
              heading={pageLabel("inbox")}
              lead=""
              layout="chat"
              scope={canReadAllTasks ? "staff" : canReadTeamTasks ? "team" : "own"}
              canUpdate={canUpdateTasks}
              canManageAny={canReadAllTasks}
              canEditPromotion={canEditPromotion}
              canCancel={canAssign}
              canTransfer={canTransfer}
              canListStaff={canReadStaff}
              selfId={profile.id}
              onUnauthorized={endSession}
              onMfaSetup={props.onMfaSetup}
            />
          ) : null}
          {page === "contacts" && canReadTasks ? (
            <ContactBoard onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} />
          ) : null}
          {page === "tasks" && canReadTasks ? (
            <WorkBoard
              heading={pageLabel("tasks")}
              lead={canReadTeamTasks ? DESK_TEXT.tasksLeadTeam[lang] : DESK_TEXT.tasksLeadOwn[lang]}
              scope={canReadAllTasks ? "staff" : canReadTeamTasks ? "team" : "own"}
              canUpdate={canUpdateTasks}
              canManageAny={canReadAllTasks}
              canEditPromotion={canEditPromotion}
              canCancel={canAssign}
              canTransfer={canTransfer}
              canListStaff={canReadStaff}
              selfId={profile.id}
              onUnauthorized={endSession}
              onMfaSetup={props.onMfaSetup}
            />
          ) : null}
          {page === "history" && (canReadCustomers || canReadTasks) ? (
            <CareHistoryBoard canPickStaff={canReadCustomers && canReadStaff} onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} />
          ) : null}
          {page === "personal" && (canReadCustomers || canReadTasks) ? (
            <PersonalReportBoard onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} />
          ) : null}
          {page === "verify" && (canReadAllTasks || canReadTeamTasks) ? (
            <VerifyBoard onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} />
          ) : null}
          {page === "queue" && canReadQueue ? (
            <QueueBoard canAssign={canAssign} canListStaff={canReadStaff} onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} />
          ) : null}
          {page === "staff" && canReadStaff ? (
            <StaffBoard
              me={profile}
              canWrite={canWriteStaff}
              onUnauthorized={endSession}
              onMfaSetup={props.onMfaSetup}
              onSessionEnded={endSession}
              onSelfUpdated={setProfile}
            />
          ) : null}
          {page === "schedule" && canReadSchedule ? (
            <ScheduleBoard
              canAdmin={canReadStaff}
              canWriteHours={canWriteSchedule && canReadStaff}
              canWriteRoster={canWriteSchedule}
              rosterScope={canReadStaff ? "all" : "team"}
              onUnauthorized={endSession}
              onMfaSetup={props.onMfaSetup}
              onDirtyChange={onScheduleDirty}
            />
          ) : null}
          {page === "warehouse" && canReadCustomers ? (
            <DataBoard mode="warehouse" canWrite={false} onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} />
          ) : null}
          {page === "distribute" && canReadCustomers ? (
            <DataBoard mode="assign" canWrite={canImportCustomers && canReadSettings} onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} />
          ) : null}
          {page === "customers" && canReadCustomers ? (
            <CustomerBoard canImport={canImportCustomers} canEditPromotion={canEditPromotion} canRevoke={canRevokeCare} canAssignOwner={canImportCustomers && canReadSettings} onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} />
          ) : null}
          {page === "campaigns" && canReadCampaigns ? (
            <CampaignBoard
              canCreate={canCreateCampaigns}
              canValidate={canValidateCampaigns}
              canLaunch={canLaunchCampaigns}
              canManage={canManageCampaigns}
              canReport={canReportCampaigns}
              onUnauthorized={endSession}
              onMfaSetup={props.onMfaSetup}
            />
          ) : null}
          {page === "memberWork" && canReadStaff ? <MemberWorkBoard onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} /> : null}
          {page === "shift" && canReportCampaigns ? <ShiftBoard onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} /> : null}
          {page === "effect" && canReportCampaigns ? <EffectBoard onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} /> : null}
          {page === "outreach" && canReportCampaigns ? <OutreachBoard canCreate={canCreateCampaigns} onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} /> : null}
          {page === "rewards" && canApproveRewards ? (
            <RewardBoard canReadCustomers={canReadCustomers} onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} />
          ) : null}
          {page === "journal" && canReadAudit ? (
            <JournalBoard canListStaff={canReadStaff} onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} />
          ) : null}
          {page === "stations" && canReadSettings ? (
            <StationBoard canWrite={canWriteSettings} onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} />
          ) : null}
          {page === "media" && canReadSettings ? (
            <MediaBoard canWrite={canWriteSettings} onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} />
          ) : null}
          {page === "stationSms" && canReadCampaigns ? (
            <StationSmsBoard canWrite={canCreateCampaigns} canTest={canLaunchCampaigns} canImport={canImportCustomers} onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} />
          ) : null}
          {page === "callTasks" && canReadCampaigns ? (
            <CampaignBoard
              voiceTasks
              canCreate={canCreateCampaigns}
              canImport={canImportCustomers}
              canValidate={canValidateCampaigns}
              canLaunch={canLaunchCampaigns}
              canManage={canManageCampaigns}
              canReport={canReportCampaigns}
              onUnauthorized={endSession}
              onMfaSetup={props.onMfaSetup}
            />
          ) : null}
          {page === "voiceReview" && canReviewRecordings ? (
            <VoiceReviewBoard onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} />
          ) : null}
          {page === "voice" && canReadCampaigns ? (
            <VoiceBoard canTest={canLaunchCampaigns} onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} />
          ) : null}
          {page === "smsHistory" && canReadCampaigns ? (
            <ProviderHistoryBoard
              channel="sms"
              title={pageLabel("smsHistory")}
              lead={DESK_TEXT.smsHistoryLead[lang]}
              canSync={canLaunchCampaigns || canManageCampaigns}
              onUnauthorized={endSession}
              onMfaSetup={props.onMfaSetup}
            />
          ) : null}
          {page === "voiceHistory" && canReadCampaigns ? (
            <ProviderHistoryBoard
              channel="ai_voice"
              title={pageLabel("voiceHistory")}
              lead={DESK_TEXT.voiceHistoryLead[lang]}
              canSync={canLaunchCampaigns || canManageCampaigns}
              onUnauthorized={endSession}
              onMfaSetup={props.onMfaSetup}
            />
          ) : null}
          {page === "rateLimit" && canReadSettings ? (
            <RateLimitBoard canWrite={canWriteSettings} onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} />
          ) : null}
          {page === "chatSpam" && canReadSettings ? (
            <SpamBoard canWrite={canWriteSettings} onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} />
          ) : null}
          {page === "chatIdle" && canReadSettings ? (
            <ChatIdleBoard canWrite={canWriteSettings} onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} />
          ) : null}
          {page === "voiceLimit" && canReadSettings ? (
            <VoiceCallBoard canWrite={canWriteSettings} onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} />
          ) : null}
          {page === "hangupSms" && canReadSettings ? (
            <HangupSmsBoard canWrite={canWriteSettings} onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} />
          ) : null}
          {page === "embed" && canReadSettings ? (
            <EmbedBoard onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} />
          ) : null}
          {page === "home" && canReadSettings ? (
            <HomeBoard canWrite={canWriteSettings} onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} />
          ) : null}
          {page === "telegram" && canManageTelegram ? (
            <TelegramBoard onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} />
          ) : null}
          {page === "telegramContacts" && canManageTelegram ? (
            <TelegramContactsBoard onUnauthorized={endSession} onMfaSetup={props.onMfaSetup} />
          ) : null}
          {page === "dify" && canReadSettings ? (
            <DifyBoard
              canWrite={canWriteSettings}
              onOpenUsage={() => openPage("aiUsage")}
              onUnauthorized={endSession}
              onMfaSetup={props.onMfaSetup}
            />
          ) : null}
          {page === "aiUsage" && (canReadSettings || canReportCampaigns) ? (
            <AiUsageBoard
              canListStaff={canReadStaff}
              canOpenConfig={canReadSettings}
              onOpenConfig={() => openPage("dify")}
              onUnauthorized={endSession}
              onMfaSetup={props.onMfaSetup}
            />
          ) : null}
          </Suspense>
          </ChunkBoundary>
        </div>
      </main>
      <Modal
        title={DESK_TEXT.unsavedTitle[lang]}
        open={pendingPage !== null}
        onCancel={() => setPendingPage(null)}
        footer={
          <Space>
            <Button onClick={() => setPendingPage(null)}>{DESK_TEXT.stay[lang]}</Button>
            <Button
              danger
              onClick={() => {
                if (pendingPage) {
                  dirtyRef.current = false;
                  setScheduleDirty(false);
                  showPage(pendingPage);
                }
                setPendingPage(null);
              }}
            >
              {DESK_TEXT.discard[lang]}
            </Button>
          </Space>
        }
      >
        {DESK_TEXT.unsavedBody[lang]}
      </Modal>
      {passwordOpen ? <PasswordDialog onClose={() => setPasswordOpen(false)} onChanged={() => props.onLoggedOut(DESK_TEXT.passwordChanged[lang])} /> : null}
      <UploadBar />
    </div>
    </ConfigProvider>
    </UiFrame>
  );
}

function MenuGroup(props: { title: string; items: NavNode[]; page: DeskPage; panelId: string | null; unread: number; verifyUnread: number; onLeaf: (page: DeskPage) => void; onBranch: (branch: NavBranch) => void }) {
  if (props.items.length === 0) {
    return null;
  }
  return (
    <div className="nav-group">
      <p className="nav-group__title">{props.title}</p>
      <ul>
        {props.items.map((item) =>
          item.kind === "leaf" ? (
            <li key={item.id}>
              <NavButton href={deskPath(item.id)} active={props.page === item.id} icon={item.icon} label={item.label} badge={item.id === "inbox" ? props.unread : item.id === "verify" ? props.verifyUnread : 0} onClick={() => props.onLeaf(item.id)} />
            </li>
          ) : (
            <li key={item.id}>
              <NavButton active={props.panelId === item.id || containsPage([item], props.page)} icon={item.icon} label={item.label} onClick={() => props.onBranch(item)} />
            </li>
          ),
        )}
      </ul>
    </div>
  );
}

function SubPanel(props: { branch: NavBranch; page: DeskPage; onOpen: (page: DeskPage) => void; onClose: () => void }) {
  return (
    <aside className="nav-panel">
      <div className="nav-panel__head">
        <p className="nav-panel__title">{props.branch.panelTitle}</p>
        <button type="button" className="nav-panel__close" title={DESK_TEXT.collapse[deskLang()]} onClick={props.onClose}>
          <LeftOutlined />
        </button>
      </div>
      <nav className="nav-panel__nav">
        {props.branch.groups.map((group) => (
          <div key={group.label ?? "items"} className="nav-group">
            {group.label ? <p className="nav-group__title">{group.label}</p> : null}
            <ul>
              {group.items.map((child) => (
                <li key={child.id}>
                  <NavButton href={deskPath(child.id)} active={props.page === child.id} icon={child.icon} label={child.label} onClick={() => props.onOpen(child.id)} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </aside>
  );
}

function NavButton(props: { active: boolean; icon: ReactNode; label: string; badge?: number; href?: string; onClick: () => void }) {
  const className = props.active ? "nav-link nav-link--active" : "nav-link";
  const body = (
    <>
      <span className="nav-link__icon">{props.icon}</span>
      <span className="nav-link__text">{props.label}</span>
      {props.badge ? <span className="nav-link__badge">{props.badge > 9 ? "9+" : props.badge}</span> : null}
    </>
  );
  if (!props.href) {
    return (
      <button className={className} type="button" onClick={props.onClick}>
        {body}
      </button>
    );
  }
  return (
    <a
      className={className}
      href={props.href}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
          return;
        }
        event.preventDefault();
        props.onClick();
      }}
    >
      {body}
    </a>
  );
}

function findBranch(items: NavNode[], id: string | null): NavBranch | null {
  if (!id) {
    return null;
  }
  const hit = items.find((item) => item.kind === "branch" && item.id === id);
  return hit && hit.kind === "branch" ? hit : null;
}

function leafPages(sections: MenuSection[]): DeskPage[] {
  const pages: DeskPage[] = [];
  for (const section of sections) {
    for (const item of section.items) {
      if (item.kind === "leaf") {
        pages.push(item.id);
        continue;
      }
      for (const group of item.groups) {
        for (const child of group.items) {
          pages.push(child.id);
        }
      }
    }
  }
  return pages;
}

function containsPage(items: NavNode[], page: DeskPage): boolean {
  return items.some((item) => (item.kind === "leaf" ? item.id === page : item.groups.some((group) => group.items.some((child) => child.id === page))));
}

function filterSections(sections: MenuSection[], query: string): MenuSection[] {
  if (!query) {
    return sections;
  }
  const matched: MenuSection[] = [];
  for (const section of sections) {
    if (section.label.toLocaleLowerCase("vi").includes(query)) {
      matched.push(section);
      continue;
    }
    const items = filterNav(section.items, query);
    if (items.length > 0) {
      matched.push({ ...section, items });
    }
  }
  return matched;
}

function filterNav(items: NavNode[], query: string): NavNode[] {
  const matched: NavNode[] = [];
  for (const item of items) {
    if (item.kind === "leaf") {
      if (item.label.toLocaleLowerCase("vi").includes(query)) {
        matched.push(item);
      }
      continue;
    }
    if (item.label.toLocaleLowerCase("vi").includes(query) || item.panelTitle.toLocaleLowerCase("vi").includes(query)) {
      matched.push(item);
      continue;
    }
    const groups = item.groups
      .map((group) => ({
        ...group,
        items: group.items.filter((child) => child.label.toLocaleLowerCase("vi").includes(query) || (group.label ?? "").toLocaleLowerCase("vi").includes(query)),
      }))
      .filter((group) => group.items.length > 0);
    if (groups.length > 0) {
      matched.push({ ...item, groups });
    }
  }
  return matched;
}
