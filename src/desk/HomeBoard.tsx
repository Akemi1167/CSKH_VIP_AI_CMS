import { Button, ColorPicker, Input, InputNumber, Select, Typography } from "antd";
import { useCallback, useEffect, useState } from "react";
import { ApiError, api } from "../api.ts";
import { Flash } from "../toast.tsx";
import { ErrorAlert } from "../ui.tsx";
import { ImageField } from "./ImageField.tsx";
import { useTr } from "./language.tsx";

type MenuItem = { label: string; link_type: LinkType; href: string; image_key: string | null; logo_url: string | null };

type LinkType = "page" | "blank" | "none";

type Banner = {
  id?: string;
  eyebrow: string;
  title: string;
  body: string;
  title_color: string;
  body_color: string;
  action_label: string;
  link_type: LinkType;
  href: string;
  image_id: string | null;
  image_key: string | null;
  image_url: string | null;
};

type DecorName = "page_bg_pc" | "page_bg_mobile" | "menu_bg_pc" | "menu_bg_mobile" | "lantern_left_pc" | "lantern_right_pc" | "lantern_left_mobile" | "lantern_right_mobile";

type DecorSlot = { key: string | null; url: string | null };

const DECOR_GROUPS: { vi: string; zh: string; lead: { name: DecorName; vi: string; zh: string }; fields: { name: DecorName; vi: string; zh: string }[] }[] = [
  {
    vi: "Máy tính",
    zh: "电脑",
    lead: { name: "page_bg_pc", vi: "Nền trang", zh: "页面背景" },
    fields: [
      { name: "menu_bg_pc", vi: "Nền menu", zh: "菜单背景" },
      { name: "lantern_left_pc", vi: "Đèn trái", zh: "左灯" },
      { name: "lantern_right_pc", vi: "Đèn phải", zh: "右灯" },
    ],
  },
  {
    vi: "Điện thoại",
    zh: "手机",
    lead: { name: "page_bg_mobile", vi: "Nền trang", zh: "页面背景" },
    fields: [
      { name: "menu_bg_mobile", vi: "Nền menu", zh: "菜单背景" },
      { name: "lantern_left_mobile", vi: "Đèn trái", zh: "左灯" },
      { name: "lantern_right_mobile", vi: "Đèn phải", zh: "右灯" },
    ],
  },
];

const DECOR_FIELDS = DECOR_GROUPS.flatMap((group) => [group.lead, ...group.fields]);

function emptyDecor(): Record<DecorName, DecorSlot> {
  return {
    page_bg_pc: { key: null, url: null },
    page_bg_mobile: { key: null, url: null },
    menu_bg_pc: { key: null, url: null },
    menu_bg_mobile: { key: null, url: null },
    lantern_left_pc: { key: null, url: null },
    lantern_right_pc: { key: null, url: null },
    lantern_left_mobile: { key: null, url: null },
    lantern_right_mobile: { key: null, url: null },
  };
}

type HomePage = {
  menu: MenuItem[];
  banners: Banner[];
  banner_interval_seconds?: number;
  notice?: string;
} & Record<`${DecorName}_key` | `${DecorName}_url`, string | null | undefined>;

const TITLE_COLOR = "#0E342E";
const BODY_COLOR = "#55706B";

const EMPTY_BANNER: Banner = {
  eyebrow: "",
  title: "",
  body: "",
  title_color: TITLE_COLOR,
  body_color: BODY_COLOR,
  action_label: "",
  link_type: "page",
  href: "",
  image_id: null,
  image_key: null,
  image_url: null,
};

export function HomeBoard(props: { canWrite: boolean; onUnauthorized: () => void; onMfaSetup: () => void }) {
  const tr = useTr();
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [intervalSeconds, setIntervalSeconds] = useState(5);
  const [ticker, setTicker] = useState("");
  const [decor, setDecor] = useState(emptyDecor);
  const [baseline, setBaseline] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const draft = JSON.stringify({ menu, banners, intervalSeconds, ticker, decor });
  const dirty = draft !== baseline;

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

  const apply = useCallback((page: HomePage) => {
    const nextMenu = page.menu.map((item) => ({
      label: item.label,
      link_type: item.link_type ?? (looksExternal(item.href) ? "blank" : "page"),
      href: item.href,
      image_key: item.image_key ?? null,
      logo_url: item.logo_url ?? null,
    }));
    const nextBanners = page.banners.map((item) => ({
      id: item.id,
      eyebrow: item.eyebrow,
      title: item.title,
      body: item.body,
      title_color: bannerColor(item.title_color, TITLE_COLOR),
      body_color: bannerColor(item.body_color, BODY_COLOR),
      action_label: item.action_label,
      link_type: item.link_type ?? "page",
      href: item.href,
      image_id: item.image_url ? item.id ?? null : null,
      image_key: null,
      image_url: item.image_url,
    }));
    const nextInterval = page.banner_interval_seconds ?? 5;
    const nextTicker = page.notice ?? "";
    const nextDecor = emptyDecor();
    for (const field of DECOR_FIELDS) {
      nextDecor[field.name] = {
        key: page[`${field.name}_key`] ?? null,
        url: page[`${field.name}_url`] ?? null,
      };
    }
    setMenu(nextMenu);
    setBanners(nextBanners);
    setIntervalSeconds(nextInterval);
    setTicker(nextTicker);
    setDecor(nextDecor);
    setBaseline(JSON.stringify({ menu: nextMenu, banners: nextBanners, intervalSeconds: nextInterval, ticker: nextTicker, decor: nextDecor }));
    setError(null);
  }, []);

  const load = useCallback(async () => {
    const page = await api<HomePage>("/api/v1/public/home");
    apply(page);
  }, [apply]);

  useEffect(() => {
    let ignore = false;
    setLoading(true);
    load()
      .catch((caught: unknown) => {
        if (ignore) {
          return;
        }
        const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tải được trang chủ", "无法加载首页"), "");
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

  function changeMenu(next: MenuItem[]) {
    setNotice(null);
    setMenu(next);
  }

  function changeBanners(next: Banner[]) {
    setNotice(null);
    setBanners(next);
  }

  function updateMenu(index: number, patch: Partial<MenuItem>) {
    setNotice(null);
    setMenu((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)));
  }

  function updateBanner(index: number, patch: Partial<Banner>) {
    setNotice(null);
    setBanners((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)));
  }

  async function save() {
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      const page = await api<HomePage>("/api/v1/admin/home", {
        method: "PUT",
        body: {
          menu: menu.map((item) => ({
            label: item.label.trim(),
            link_type: item.link_type,
            href: item.link_type === "none" ? "" : item.href.trim(),
            image_key: item.image_key,
          })),
          banners: banners.map((item) => ({
            eyebrow: item.eyebrow.trim(),
            title: item.title.trim(),
            body: item.body.trim(),
            title_color: bannerColor(item.title_color, TITLE_COLOR),
            body_color: bannerColor(item.body_color, BODY_COLOR),
            action_label: item.action_label.trim(),
            link_type: item.link_type,
            href: item.link_type === "none" ? "" : item.href.trim(),
            image_id: item.image_key ? null : item.image_id,
            image_key: item.image_key,
          })),
          banner_interval_seconds: intervalSeconds,
          notice: ticker.trim(),
          menu_bg_pc_key: decor.menu_bg_pc.key,
          menu_bg_mobile_key: decor.menu_bg_mobile.key,
          page_bg_pc_key: decor.page_bg_pc.key,
          page_bg_mobile_key: decor.page_bg_mobile.key,
          lantern_left_pc_key: decor.lantern_left_pc.key,
          lantern_right_pc_key: decor.lantern_right_pc.key,
          lantern_left_mobile_key: decor.lantern_left_mobile.key,
          lantern_right_mobile_key: decor.lantern_right_mobile.key,
        },
      });
      apply(page);
      setNotice(tr("Đã lưu menu và banner trang chủ.", "已保存首页菜单和横幅。"));
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không lưu được trang chủ", "无法保存首页"), "");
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
            {tr("Trang chủ", "首页")}
          </Typography.Title>
          <Typography.Text type="secondary">{tr("Thứ tự trong danh sách là thứ tự trên trang chat.", "列表顺序就是聊天首页的显示顺序。")}</Typography.Text>
        </div>
        {props.canWrite ? (
          <Button type="primary" loading={saving} disabled={!dirty || loading} onClick={() => void save()}>
            {tr("Lưu", "保存")}
          </Button>
        ) : null}
      </div>
      {error ? <ErrorAlert error={error} /> : null}
      <Flash text={notice} />
      <div className="home-editor">
        <section>
          <header>
            <Typography.Title level={5}>{tr("Menu", "菜单")}</Typography.Title>
            {props.canWrite ? (
              <Button size="small" disabled={loading || menu.length >= 12} onClick={() => changeMenu([...menu, { label: "", link_type: "page", href: "/", image_key: null, logo_url: null }])}>
                {tr("Thêm mục", "添加项")}
              </Button>
            ) : null}
          </header>
          {menu.length === 0 ? <Typography.Text type="secondary">{tr("Chưa có mục menu.", "还没有菜单项。")}</Typography.Text> : null}
          {menu.length > 0 ? (
            <div className="home-menu">
              <div className="home-menu__head">
                <span>{tr("Logo", "标志")}</span>
                <span>{tr("Tên mục", "名称")}</span>
                <span>{tr("Kiểu", "方式")}</span>
                <span>{tr("Đường dẫn", "路径")}</span>
                <span />
              </div>
              {menu.map((item, index) => (
                <div key={`menu-${index}`} className="home-menu__line">
                  <ImageField
                    compact
                    url={item.logo_url ?? ""}
                    disabled={!props.canWrite || loading}
                    onError={setError}
                    onChange={(next) => updateMenu(index, { image_key: next.key, logo_url: next.url || null })}
                  />
                  <Input value={item.label} maxLength={40} placeholder={tr("Tên mục", "名称")} disabled={!props.canWrite || loading} onChange={(event) => updateMenu(index, { label: event.target.value })} />
                  <LinkChoice
                    lined
                    linkType={item.link_type}
                    href={item.href}
                    disabled={!props.canWrite || loading}
                    onChange={(next) => updateMenu(index, next)}
                  />
                  {props.canWrite ? (
                    <div className="home-row__actions">
                      <Button size="small" disabled={index === 0} onClick={() => changeMenu(move(menu, index, -1))}>
                        {tr("Lên", "上移")}
                      </Button>
                      <Button size="small" disabled={index === menu.length - 1} onClick={() => changeMenu(move(menu, index, 1))}>
                        {tr("Xuống", "下移")}
                      </Button>
                      <Button size="small" danger onClick={() => changeMenu(menu.filter((_, itemIndex) => itemIndex !== index))}>
                        {tr("Xóa", "删除")}
                      </Button>
                    </div>
                  ) : (
                    <span />
                  )}
                </div>
              ))}
            </div>
          ) : null}
          <p className="home-hint">{tr("Bỏ trống logo thì menu hiện tên mục.", "标志留空则菜单显示名称。")}</p>
        </section>
        <section>
          <header>
            <Typography.Title level={5}>{tr("Hiển thị", "显示")}</Typography.Title>
          </header>
          <div className="home-settings">
            <div className="home-field">
              <span>{tr("Tốc độ chuyển banner", "横幅切换速度")}</span>
              <InputNumber
                min={2}
                max={30}
                precision={0}
                value={intervalSeconds}
                addonAfter={tr("giây", "秒")}
                disabled={!props.canWrite || loading}
                onChange={(value) => {
                  setNotice(null);
                  setIntervalSeconds(typeof value === "number" ? Math.min(30, Math.max(2, Math.round(value))) : 5);
                }}
              />
            </div>
            <div className="home-field">
              <span>{tr("Thông báo chạy", "滚动通知")}</span>
              <Input.TextArea
                value={ticker}
                maxLength={300}
                rows={1}
                autoSize={{ minRows: 1, maxRows: 2 }}
                placeholder={tr("Ví dụ: Bảo trì từ 1 giờ đến 3 giờ sáng. Để trống thì không hiện.", "例如：凌晨 1 点至 3 点维护。留空则不显示。")}
                disabled={!props.canWrite || loading}
                onChange={(event) => {
                  setNotice(null);
                  setTicker(event.target.value);
                }}
              />
            </div>
          </div>
          <div className="home-stages">
            {DECOR_GROUPS.map((group) => (
              <section key={group.vi} className="home-stage">
                <h6>{tr(group.vi, group.zh)}</h6>
                <div className="home-field">
                  <span>{tr(group.lead.vi, group.lead.zh)}</span>
                  <ImageField
                    compact
                    url={decor[group.lead.name].url ?? ""}
                    disabled={!props.canWrite || loading}
                    onError={setError}
                    onChange={(next) => {
                      setNotice(null);
                      setDecor((current) => ({ ...current, [group.lead.name]: { key: next.key, url: next.url || null } }));
                    }}
                  />
                </div>
                <div className="home-stage__slots">
                  {group.fields.map((field) => (
                    <div className="home-field" key={field.name}>
                      <span>{tr(field.vi, field.zh)}</span>
                      <ImageField
                        compact
                        url={decor[field.name].url ?? ""}
                        disabled={!props.canWrite || loading}
                        onError={setError}
                        onChange={(next) => {
                          setNotice(null);
                          setDecor((current) => ({ ...current, [field.name]: { key: next.key, url: next.url || null } }));
                        }}
                      />
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
          <p className="home-hint">{tr("Bỏ trống nền trang, nền menu hoặc đèn thì trang giữ ảnh đang có.", "页面背景、菜单背景或灯笼留空则保持现有图片。")}</p>
        </section>
        <section>
          <header>
            <Typography.Title level={5}>{tr("Banner khuyến mãi", "促销横幅")}</Typography.Title>
            {props.canWrite ? (
              <Button size="small" disabled={loading || banners.length >= 8} onClick={() => changeBanners([...banners, { ...EMPTY_BANNER }])}>
                {tr("Thêm banner", "添加横幅")}
              </Button>
            ) : null}
          </header>
          {banners.length === 0 ? <Typography.Text type="secondary">{tr("Chưa có banner.", "还没有横幅。")}</Typography.Text> : null}
          {banners.map((item, index) => (
            <article key={`banner-${index}`} className="home-banner">
              <div className="home-banner__fields">
                <Input value={item.eyebrow} maxLength={40} placeholder={tr("Nhãn nhỏ", "小标签")} disabled={!props.canWrite || loading} onChange={(event) => updateBanner(index, { eyebrow: event.target.value })} />
                <Input value={item.action_label} maxLength={40} placeholder={tr("Chữ trên nút", "按钮文字")} disabled={!props.canWrite || loading} onChange={(event) => updateBanner(index, { action_label: event.target.value })} />
                <div className="home-field">
                  <span>{tr("Tiêu đề", "标题")}</span>
                  <div className="home-color-row">
                    <Input
                      value={item.title}
                      maxLength={120}
                      placeholder={tr("Tiêu đề", "标题")}
                      style={{ color: item.title_color }}
                      disabled={!props.canWrite || loading}
                      onChange={(event) => updateBanner(index, { title: event.target.value })}
                    />
                    <ColorPicker
                      value={item.title_color}
                      disabled={!props.canWrite || loading}
                      disabledAlpha
                      format="hex"
                      onChange={(color) => updateBanner(index, { title_color: pickedColor(color.toHexString(), TITLE_COLOR) })}
                    />
                  </div>
                </div>
                <div className="home-field">
                  <span>{tr("Nội dung", "内容")}</span>
                  <div className="home-color-row">
                    <Input.TextArea
                      value={item.body}
                      maxLength={400}
                      rows={1}
                      autoSize={{ minRows: 1, maxRows: 2 }}
                      placeholder={tr("Nội dung", "内容")}
                      style={{ color: item.body_color }}
                      disabled={!props.canWrite || loading}
                      onChange={(event) => updateBanner(index, { body: event.target.value })}
                    />
                    <ColorPicker
                      value={item.body_color}
                      disabled={!props.canWrite || loading}
                      disabledAlpha
                      format="hex"
                      onChange={(color) => updateBanner(index, { body_color: pickedColor(color.toHexString(), BODY_COLOR) })}
                    />
                  </div>
                </div>
                <div className="home-banner__link">
                  <LinkChoice
                    linkType={item.link_type}
                    href={item.href}
                    disabled={!props.canWrite || loading}
                    onChange={(next) => updateBanner(index, next)}
                  />
                </div>
              </div>
              <aside className="home-banner__side">
                <ImageField
                  compact
                  url={item.image_url ?? ""}
                  disabled={!props.canWrite || loading}
                  onChange={(next) => updateBanner(index, { image_id: null, image_key: next.key, image_url: next.url || null })}
                  onError={(problem) => {
                    if (!failAuth(problem)) {
                      setError(problem);
                    }
                  }}
                />
                {props.canWrite ? (
                  <div className="home-row__actions">
                    <Button size="small" disabled={index === 0} onClick={() => changeBanners(move(banners, index, -1))}>
                      {tr("Lên", "上移")}
                    </Button>
                    <Button size="small" disabled={index === banners.length - 1} onClick={() => changeBanners(move(banners, index, 1))}>
                      {tr("Xuống", "下移")}
                    </Button>
                    <Button size="small" danger onClick={() => changeBanners(banners.filter((_, itemIndex) => itemIndex !== index))}>
                      {tr("Xóa", "删除")}
                    </Button>
                  </div>
                ) : null}
              </aside>
            </article>
          ))}
        </section>
      </div>
    </section>
  );
}

function LinkChoice(props: { lined?: boolean; linkType: LinkType; href: string; disabled: boolean; onChange: (next: { link_type: LinkType; href: string }) => void }) {
  const tr = useTr();
  const options = [
    { value: "page" as const, label: tr("Trong trang", "站内打开") },
    { value: "blank" as const, label: tr("Link ngoài", "外部链接") },
    { value: "none" as const, label: tr("Không chuyển", "不跳转") },
  ];
  const select = (
    <Select
      value={props.linkType}
      options={options}
      disabled={props.disabled}
      onChange={(value: LinkType) => props.onChange({ link_type: value, href: value === "none" ? "" : props.href })}
    />
  );
  const path =
    props.linkType === "none" ? (
      <span />
    ) : (
      <Input
        value={props.href}
        maxLength={300}
        placeholder={props.linkType === "blank" ? "https://example.com" : "/khuyen-mai"}
        disabled={props.disabled}
        onChange={(event) => {
          const href = event.target.value;
          props.onChange({ link_type: props.linkType === "page" && looksExternal(href) ? "blank" : props.linkType, href });
        }}
      />
    );
  if (props.lined) {
    return (
      <>
        {select}
        {path}
      </>
    );
  }
  return (
    <>
      <div className="home-field">
        <span>{tr("Kiểu chuyển hướng", "跳转方式")}</span>
        {select}
      </div>
      {props.linkType === "none" ? null : (
        <div className="home-field">
          <span>{props.linkType === "blank" ? tr("Địa chỉ web", "网址") : tr("Đường dẫn trong trang", "站内路径")}</span>
          {path}
        </div>
      )}
    </>
  );
}

function bannerColor(value: string | undefined, fallback: string): string {
  return pickedColor(value ?? "", fallback);
}

function pickedColor(value: string, fallback: string): string {
  const match = /^#([0-9A-Fa-f]{6})/.exec(value.trim());
  return match ? `#${match[1].toUpperCase()}` : fallback;
}

function looksExternal(value: string): boolean {
  const text = value.trim();
  return /^https?:\/\//i.test(text) || /^[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?:[/?#]\S*)?$/.test(text);
}

function move<T>(items: T[], index: number, direction: -1 | 1): T[] {
  const next = index + direction;
  if (next < 0 || next >= items.length) {
    return items;
  }
  const copy = [...items];
  const [item] = copy.splice(index, 1);
  if (!item) {
    return items;
  }
  copy.splice(next, 0, item);
  return copy;
}
