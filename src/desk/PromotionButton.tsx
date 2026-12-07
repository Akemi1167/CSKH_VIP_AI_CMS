import { Button, InputNumber, Popover } from "antd";
import { useState } from "react";
import { useTr } from "./language.tsx";

const MAX_POINTS = 99_999_999;

export function formatPoints(value: number): string {
  return new Intl.NumberFormat("vi-VN").format(value);
}

export function PromotionButton(props: {
  recorded: boolean;
  points: number | null;
  canEdit: boolean;
  busy: boolean;
  size?: "small" | "middle";
  onSave: (points: number) => Promise<void>;
  onClear: () => Promise<void>;
}) {
  const tr = useTr();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<number | null>(props.points);
  const locked = props.recorded && !props.canEdit;
  const label = props.recorded
    ? props.points
      ? tr(`Đã nhận ${formatPoints(props.points)}`, `已领 ${formatPoints(props.points)}`)
      : tr("Đã ghi nhận", "已记录")
    : tr("Đã nhận khuyến mãi", "已领优惠");

  if (locked) {
    return (
      <Button size={props.size} disabled onClick={(event) => event.stopPropagation()}>
        {label}
      </Button>
    );
  }

  async function save() {
    if (!draft || draft < 1) {
      return;
    }
    try {
      await props.onSave(draft);
      setOpen(false);
    } catch {
      // The caller shows the error and the popover stays open.
    }
  }

  async function clear() {
    try {
      await props.onClear();
      setOpen(false);
    } catch {
      // The caller shows the error and the popover stays open.
    }
  }

  return (
    <Popover
      trigger="click"
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setDraft(props.points);
        }
      }}
      content={
        <div className="promo-pop" onClick={(event) => event.stopPropagation()}>
          <p>{props.recorded ? tr("Sửa số điểm khuyến mãi", "修改优惠点数") : tr("Nhập số điểm khuyến mãi", "填写优惠点数")}</p>
          <InputNumber
            min={1}
            max={MAX_POINTS}
            precision={0}
            value={draft ?? undefined}
            placeholder="1888"
            style={{ width: "100%" }}
            onChange={(value) => setDraft(typeof value === "number" ? value : null)}
          />
          <div className="promo-pop__actions">
            <Button size="small" onClick={() => setOpen(false)}>
              {tr("Không", "取消")}
            </Button>
            {props.recorded ? (
              <Button size="small" danger disabled={props.busy} onClick={() => void clear()}>
                {tr("Gỡ thẻ", "移除")}
              </Button>
            ) : null}
            <Button size="small" type="primary" disabled={props.busy || !draft || draft < 1} onClick={() => void save()}>
              {props.recorded ? tr("Lưu", "保存") : tr("Ghi nhận", "记录")}
            </Button>
          </div>
        </div>
      }
    >
      <Button size={props.size} disabled={props.busy} onClick={(event) => event.stopPropagation()}>
        {label}
      </Button>
    </Popover>
  );
}
