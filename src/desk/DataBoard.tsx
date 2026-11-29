import { Button, Select, Table, Typography } from "antd";
import type { TableColumnsType } from "antd";
import { useCallback, useEffect, useState } from "react";
import { ApiError, api } from "../api.ts";
import { formatStamp } from "../copy.ts";
import type { Page, VipCustomer } from "../types.ts";
import { ErrorAlert } from "../ui.tsx";
import { useTr } from "./language.tsx";
import { ListPager } from "./pager.tsx";

type StationStaff = { id: string; display_name: string };

export function DataBoard(props: {
  mode: "warehouse" | "assign";
  canWrite: boolean;
  onUnauthorized: () => void;
  onMfaSetup: () => void;
}) {
  const tr = useTr();
  const [site, setSite] = useState("");
  const [stations, setStations] = useState<string[]>([]);
  const [staffBySite, setStaffBySite] = useState<Record<string, StationStaff[]>>({});
  const [items, setItems] = useState<VipCustomer[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [ownerId, setOwnerId] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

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

  const load = useCallback(async (nextSite: string, nextPage: number) => {
    const params = new URLSearchParams({ status: "active", pool: "kho_data", page: String(nextPage) });
    if (nextSite) {
      params.set("site", nextSite);
    }
    const result = await api<Page<VipCustomer>>(`/api/v1/vip-customers?${params.toString()}`);
    setItems(result.items);
    setTotal(result.total ?? result.items.length);
    setError(null);
  }, []);

  useEffect(() => {
    let ignore = false;
    api<{ items: { code: string }[] }>("/api/v1/stations")
      .then((result) => {
        if (!ignore) {
          setStations(result.items.map((item) => item.code));
        }
      })
      .catch(() => undefined);
    if (props.mode === "assign" && props.canWrite) {
      api<{ items: { code: string; staff: StationStaff[] }[] }>("/api/v1/admin/stations")
        .then((result) => {
          if (ignore) {
            return;
          }
          const next: Record<string, StationStaff[]> = {};
          for (const station of result.items) {
            next[station.code] = station.staff ?? [];
          }
          setStaffBySite(next);
        })
        .catch(() => undefined);
    }
    return () => {
      ignore = true;
    };
  }, [props.canWrite, props.mode]);

  useEffect(() => {
    let ignore = false;
    setLoading(true);
    load(site, page)
      .catch((caught: unknown) => {
        if (ignore) {
          return;
        }
        const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tải được kho data", "无法加载数据集中库"), "");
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
  }, [failAuth, load, page, site]);

  async function assign() {
    if (!ownerId || selected.length === 0) {
      return;
    }
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      for (const id of selected) {
        await api(`/api/v1/vip-customers/${id}/care-pool`, { method: "PUT", body: { pool: "active" } });
        await api(`/api/v1/vip-customers/${id}/owner`, { method: "PUT", body: { user_id: ownerId } });
      }
      setNotice(tr(`Đã phân bổ ${selected.length} hội viên.`, `已分配 ${selected.length} 名会员。`));
      setOwnerId(undefined);
      setSelected([]);
      await load(site, page);
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không phân bổ được data", "无法分配数据"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
      await load(site, page).catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }

  const columns: TableColumnsType<VipCustomer> = [
    { title: tr("Tài khoản", "账号"), ellipsis: true, render: (_, row) => row.game_account || row.display_name },
    { title: tr("Số", "号码"), dataIndex: "phone_mask", width: 140 },
    { title: "VIP", dataIndex: "tier", width: 100, render: (tier: string | null) => (tier ? tier.toUpperCase() : "—") },
    { title: tr("Trang", "站点"), dataIndex: "site", width: 110, render: (value: string | null) => value || "—" },
    { title: tr("Tạo lúc", "创建时间"), dataIndex: "created_at", width: 160, render: (value: string) => formatStamp(value) },
  ];
  const agents = site ? (staffBySite[site] ?? []) : [];

  return (
    <section>
      <div className="page-header">
        <div>
          <Typography.Title level={3} className="page-header__title">
            {props.mode === "warehouse" ? tr("Kho Data tập trung", "数据集中库") : tr("Phân bổ Data", "数据分配")}
          </Typography.Title>
          <Typography.Text type="secondary">
            {props.mode === "warehouse"
              ? tr("Hội viên đang ở kho data, chưa có người giữ.", "会员在数据集中库里，还没有负责人。")
              : tr("Chọn hội viên trong kho, rồi giao cho nhân viên của đúng hậu đài. Sau khi giao, hội viên về đang chăm sóc.", "从库中选择会员，分配给对应站点的员工。分配后，会员进入关怀中。")}
          </Typography.Text>
        </div>
      </div>
      <div className="filter-bar">
        <div className="filter-bar__fields">
          <Select
            value={site || "all"}
            style={{ width: 160 }}
            options={[{ value: "all", label: tr("Mọi trang", "全部站点") }, ...stations.map((code) => ({ value: code, label: code }))]}
            onChange={(value: string) => {
              setPage(1);
              setSelected([]);
              setSite(value === "all" ? "" : value);
              setOwnerId(undefined);
            }}
          />
          {props.mode === "assign" && props.canWrite ? (
            <>
              <Select
                showSearch
                optionFilterProp="label"
                placeholder={tr("Nhân viên nhận", "接收员工")}
                style={{ width: 220 }}
                value={ownerId}
                disabled={!site}
                options={agents.map((person) => ({ value: person.id, label: person.display_name }))}
                onChange={setOwnerId}
              />
              <Button type="primary" loading={busy} disabled={!ownerId || selected.length === 0} onClick={() => void assign()}>
                {tr("Phân bổ", "分配")} {selected.length > 0 ? selected.length : ""}
              </Button>
            </>
          ) : null}
        </div>
      </div>
      {error ? <ErrorAlert error={error} /> : null}
      {notice ? <Typography.Paragraph type="success">{notice}</Typography.Paragraph> : null}
      {props.mode === "assign" && props.canWrite && !site ? <p className="page-note">{tr("Chọn một trang trước khi phân bổ.", "请先选择站点再分配。")}</p> : null}
      <Table
        rowKey="id"
        size="middle"
        loading={loading}
        columns={columns}
        dataSource={items}
        pagination={false}
        locale={{ emptyText: loading ? " " : tr("Kho data trống.", "数据集中库是空的。") }}
        rowSelection={
          props.mode === "assign" && props.canWrite
            ? { selectedRowKeys: selected, onChange: (keys) => setSelected(keys.map(String)) }
            : undefined
        }
      />
      <ListPager page={page} total={total} disabled={loading} onChange={setPage} />
    </section>
  );
}
