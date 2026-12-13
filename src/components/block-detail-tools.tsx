import { RebarDrawingImport } from "./rebar-drawing-import";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Camera,
  FileUp,
  LockKeyhole,
  Pencil,
  Plus,
  Save,
  Trash2,
  UnlockKeyhole,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useT } from "@/lib/i18n";
import { usePrefs } from "@/lib/preferences";
import { fixStorageUrl } from "@/lib/storage-url";
import { compressImageFile } from "@/lib/image-compress";
import { formatDate } from "@/lib/constants";
import {
  addConstructionPayout,
  deleteConstructionRow,
  saveConstructionDelivery,
  saveConstructionElement,
  saveConstructionLevel,
  saveConstructionRate,
  saveElementPhoto,
  deleteElementPhoto,
} from "@/lib/construction-detail.functions";
import {
  DETAIL_KINDS,
  KIND_NAMES,
  delivered,
  deviation,
  drawingLabels,
  elementInput,
  floorAccrual,
  rebarTonnes,
  sumVolume,
  volumeReadiness,
  type ElementRecord,
  type RateRecord,
  type RebarLine,
  type DeliveryRecord,
} from "@/lib/construction-detail";
import type { ConstructionDetailData } from "@/lib/construction-detail-data";

const td = "border-b border-border px-3 py-2 text-sm";
const states = { ahead: "Не начато", work: "В работе", done: "Выполнено" } as const;
function Choice({
  value,
  onChange,
  options,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  label: string;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
function Field({
  label,
  value,
  onChange,
  type = "text",
  required = false,
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
}) {
  return (
    <Label className="grid gap-1.5 text-sm font-normal">
      {label}
      <Input
        type={type}
        required={required}
        value={value}
        {...(type === "number" ? { min: 0, step: "any" } : { maxLength: 200 })}
        onChange={(e) => onChange(e.target.value)}
      />
    </Label>
  );
}
function volume(value: number | null, unit = "") {
  return value == null
    ? "—"
    : `${value.toLocaleString("ru-RU", { maximumFractionDigits: 3 })}${unit ? ` ${unit}` : ""}`;
}
const today = () => new Date().toISOString().slice(0, 10);
export type ToolView = "readiness" | "deliveries" | "register" | "pay" | null;
export function BlockDetailTools({
  projectId,
  data,
  rows,
  floorCount,
  level,
  onLevel,
  selected,
  canEdit,
  withMoney,
  view,
  onView,
  onSelect,
  onSaved,
}: {
  projectId: string;
  data: ConstructionDetailData | undefined;
  rows: ElementRecord[];
  floorCount: number;
  level: number;
  onLevel: (level: number) => void;
  selected: ElementRecord | null;
  canEdit: boolean;
  withMoney: boolean;
  view: ToolView;
  onView: (v: ToolView) => void;
  onSelect: (row: ElementRecord | null) => void;
  onSaved: () => void;
}) {
  const { tr } = useT();
  const { formatMoney } = usePrefs();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<"level" | "delivery" | "rate" | "payout" | "new" | null>(
    null,
  );
  const [delivery, setDelivery] = useState<DeliveryRecord | null>(null);
  const saveElement = useServerFn(saveConstructionElement),
    saveLevel = useServerFn(saveConstructionLevel),
    saveDelivery = useServerFn(saveConstructionDelivery),
    saveRate = useServerFn(saveConstructionRate),
    addPayout = useServerFn(addConstructionPayout),
    removeRow = useServerFn(deleteConstructionRow);
  const name = (floor: number) =>
    data?.levels?.find((row) => row.level === floor)?.label || `${floor + 1} ${tr("этаж")}`;
  const locked = (floor: number) =>
    data?.levels?.some((row) => row.level === floor && row.locked) ?? false;
  const rate = data?.rates?.find((row) => row.level === level);
  const refresh = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["construction-detail", projectId] }),
      qc.invalidateQueries({ queryKey: ["block-card", projectId] }),
      qc.invalidateQueries({ queryKey: ["construction-site"] }),
      qc.invalidateQueries({ queryKey: ["monitoring-3d"] }),
    ]);
    onSaved();
  };
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
      await refresh();
      toast.success(tr("Сохранено"));
      setDialog(null);
      onSelect(null);
    } catch {
      toast.error(tr("Не удалось сохранить: проверьте данные и доступность этажа"));
    } finally {
      setBusy(false);
    }
  };
  const floorOptions = Array.from({ length: floorCount }, (_, i) => ({
    value: String(i),
    label: name(i),
  }));
  const editButton = (label: string, action: () => void, Icon = Pencil) => (
    <Button size="sm" variant="outline" disabled={busy} onClick={action}>
      <Icon className="mr-2 h-4 w-4" />
      {tr(label)}
    </Button>
  );
  const completed = rows.filter((row) => row.level === level && row.status === "done");
  const floorRows = rows.filter((row) => row.level === level);
  return (
    <>
      {view === null && (
        <div className="mt-4 space-y-4 border-t border-border pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="mr-auto font-semibold">
              {name(level)}{" "}
              {locked(level) && (
                <LockKeyhole className="ml-1 inline h-4 w-4 text-muted-foreground" />
              )}
            </h3>
            {canEdit &&
              editButton(
                "Настройки уровня",
                () => setDialog("level"),
                locked(level) ? UnlockKeyhole : LockKeyhole,
              )}
            {withMoney &&
              canEdit &&
              !locked(level) &&
              editButton("Расценки", () => setDialog("rate"))}
            {editButton("Все конструкции этого уровня", () => onView("register"))}
            {editButton("Расчёт готовности", () => onView("readiness"))}
          </div>
          <h3 className="font-semibold">{tr("Материалы и расценки")}</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] text-left">
              <thead>
                <tr>
                  {[
                    "Материал",
                    "План",
                    "Выполнено",
                    ...(withMoney ? ["Расценка", "По выполнению"] : []),
                  ].map((h) => (
                    <th key={h} className={td}>
                      {tr(h)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(["concrete", "rebar"] as const).map((key) => {
                  const plan = sumVolume(floorRows, key),
                    done = sumVolume(completed, key);
                  const price = rate?.[key === "concrete" ? "concrete_rate" : "rebar_rate"];
                  return (
                    <tr key={key}>
                      <th className={td}>{tr(key === "concrete" ? "Бетон, м³" : "Арматура, т")}</th>
                      <td className={td}>
                        {volume(plan.value)}
                        {plan.missing > 0 && (
                          <span
                            className="ml-1 text-warning-foreground"
                            title={tr("Часть объёмов не заполнена")}
                          >
                            *
                          </span>
                        )}
                      </td>
                      <td className={td}>
                        {volume(completed.length ? done.value : 0)}
                        {done.missing > 0 && " *"}
                      </td>
                      {withMoney && (
                        <>
                          <td className={td}>{price == null ? "—" : formatMoney(price)}</td>
                          <td className={td}>
                            {price == null || done.missing
                              ? "—"
                              : formatMoney((done.value ?? 0) * price)}
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {selected && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) onSelect(null);
          }}
        >
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>
                {selected.label} · {name(selected.level)}
              </DialogTitle>
            </DialogHeader>
            <ElementForm
              key={selected.element_key}
              row={selected}
              disabled={!canEdit || locked(selected.level) || busy}
              onSave={(row) => void run(() => saveElement({ data: row }))}
            />
            <ElementPhotos
              projectId={projectId}
              elementKey={selected.element_key}
              canEdit={canEdit && !locked(selected.level)}
            />
          </DialogContent>
        </Dialog>
      )}
      {view && (
        <section className="space-y-3 border-t border-border pt-4" data-testid={`detail-${view}`}>
          <header className="flex flex-wrap items-center gap-2">
            <h2 className="mr-auto text-lg font-bold">
              {tr(
                view === "readiness"
                  ? "Расчёт готовности"
                  : view === "deliveries"
                    ? "Приёмка материалов"
                    : view === "register"
                      ? "Наименования элементов объекта"
                      : "Поэтажная оплата",
              )}
            </h2>
            <Button variant="ghost" size="sm" onClick={() => onView(null)}>
              {tr("Закрыть")}
            </Button>
          </header>
          {(view === "register" || view === "pay") && <div className="max-w-xs"><Choice label={tr("Уровень")} value={String(level)} onChange={value => onLevel(Number(value))} options={floorOptions} /></div>}
          {!data ? (
            <p role="status">{tr("Загрузка…")}</p>
          ) : (
            <>
              {view === "readiness" && (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[860px] text-left">
                      <thead>
                        <tr>
                          {[
                            "Уровень",
                            "Бетон: план",
                            "Бетон: выполнено",
                            "Бетон: факт",
                            "Δ бетон",
                            "Арматура: план",
                            "Арматура: выполнено",
                            "Арматура: факт",
                            "Δ арматура",
                            "Готовность",
                            "Изменения",
                          ].map((h) => (
                            <th key={h} className={td}>
                              {tr(h)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {Array.from({ length: floorCount }, (_, floor) => {
                          const parts = rows.filter((r) => r.level === floor);
                          const ready = volumeReadiness(parts);
                          return (
                            <tr key={floor}>
                              <th className={td}>{name(floor)}</th>
                              {(["concrete", "rebar"] as const).map((material) => {
                                const plan = sumVolume(parts, material),
                                  done = sumVolume(
                                    parts.filter((r) => r.status === "done"),
                                    material,
                                  ),
                                  fact = data.deliveries
                                    ? delivered(data.deliveries, floor, material)
                                    : null;
                                const expected = done.missing
                                  ? null
                                  : (done.value ?? (parts.length ? 0 : null));
                                const diff = deviation(expected, fact);
                                return (
                                  <FragmentCells
                                    key={material}
                                    values={[
                                      `${volume(plan.value)}${plan.missing ? " *" : ""}`,
                                      `${volume(expected)}${done.missing ? " *" : ""}`,
                                      <Button
                                        variant="link"
                                        size="sm"
                                        className="h-auto p-0"
                                        onClick={() => onView("deliveries")}
                                      >
                                        {volume(fact)}
                                      </Button>,
                                      diff
                                        ? `${volume(diff.quantity)} · ${volume(diff.percent)}%`
                                        : "—",
                                    ]}
                                  />
                                );
                              })}
                              <td className={td}>{ready == null ? "—" : `${ready}%`}</td>
                              <td className={td}>{tr(locked(floor) ? "Закрыты" : "Разрешены")}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {!data.elements || !data.deliveries ? (
                    <p role="alert" className="text-destructive">
                      {tr("Часть данных недоступна")}
                    </p>
                  ) : null}
                </>
              )}
              {view === "deliveries" && (
                <>
                  <div className="flex flex-wrap gap-2">
                    {canEdit &&
                      editButton(
                        "Добавить накладную",
                        () => {
                          setDelivery(null);
                          setDialog("delivery");
                        },
                        Plus,
                      )}
                    <span className="self-center text-sm text-muted-foreground">
                      {tr("Без этажа")}:{" "}
                      {data.deliveries?.filter((d) => d.level == null).length ?? "—"}
                    </span>
                  </div>
                  {data.deliveries == null ? (
                    <p role="alert">{tr("Часть данных недоступна")}</p>
                  ) : !data.deliveries.length ? (
                    <p className="text-muted-foreground">{tr("Записей пока нет")}</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[650px] text-left">
                        <thead>
                          <tr>
                            {[
                              "Дата",
                              "Накладная",
                              "Уровень",
                              "Материал",
                              "Количество",
                              "Поставщик",
                              "Склад",
                              "Действия",
                            ].map((h) => (
                              <th key={h} className={td}>
                                {tr(h)}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {data.deliveries.map((row) => (
                            <tr key={row.id}>
                              <td className={td}>{formatDate(row.delivery_date)}</td>
                              <td className={td}>{row.document || "—"}</td>
                              <td className={td}>
                                {row.level == null ? tr("Без этажа") : name(row.level)}
                              </td>
                              <td className={td}>
                                {tr(row.material === "concrete" ? "Бетон" : "Арматура")}
                              </td>
                              <td className={td}>
                                {volume(
                                  Number(row.quantity),
                                  row.material === "concrete" ? "м³" : "т",
                                )}
                              </td>
                              <td className={td}>{row.supplier || "—"}</td>
                              <td className={td} data-testid="delivery-posted">
                                {row.warehouse_receipt_id ? tr("Проведено") : "—"}
                              </td>
                              <td className={`${td} whitespace-nowrap`}>
                                {canEdit && (row.level == null || !locked(row.level)) && (
                                  <>
                                    <Button
                                      size="icon"
                                      variant="ghost"
                                      title={tr("Изменить")}
                                      aria-label={tr("Изменить")}
                                      onClick={() => {
                                        setDelivery(row);
                                        setDialog("delivery");
                                      }}
                                    >
                                      <Pencil className="h-4 w-4" />
                                    </Button>
                                    <Button
                                      size="icon"
                                      variant="ghost"
                                      title={tr("Удалить")}
                                      aria-label={tr("Удалить")}
                                      disabled={busy}
                                      onClick={() => {
                                        if (window.confirm(tr("Удалить запись?")))
                                          void run(() =>
                                            removeRow({
                                              data: {
                                                project_id: projectId,
                                                id: row.id,
                                                table: "construction_deliveries",
                                              },
                                            }),
                                          );
                                      }}
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </Button>
                                  </>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
              {view === "register" && (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    {canEdit && !locked(level) && (
                      <>
                        {editButton("Добавить элемент", () => setDialog("new"), Plus)}
                        <DrawingImport
                          busy={busy}
                          onLabels={(labels) =>
                            onSelect({
                              project_id: projectId,
                              element_key: `${level}:x${crypto.randomUUID()}`,
                              level,
                              kind: "columns",
                              label: labels[0] ?? "К-1",
                              axes: "",
                              concrete: null,
                              rebar: null,
                              status: "ahead",
                              note: labels.join(", "),
                            })
                          }
                        />
                      </>
                    )}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[560px] text-left">
                      <thead>
                        <tr>
                          {["Уровень", "Элемент", "Оси", "Бетон, м³", "Арматура, т", "Статус"].map(
                            (h) => (
                              <th className={td} key={h}>
                                {tr(h)}
                              </th>
                            ),
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {rows
                          .filter((r) => r.level === level)
                          .map((row) => (
                            <tr key={row.element_key}>
                              <td className={td}>{name(row.level)}</td>
                              <td className={td}>
                                <Button
                                  variant="link"
                                  size="sm"
                                  className="h-auto p-0"
                                  onClick={() => onSelect(row)}
                                >
                                  {row.label}
                                </Button>
                              </td>
                              <td className={td}>{row.axes || "—"}</td>
                              <td className={td}>{volume(row.concrete)}</td>
                              <td className={td}>{volume(row.rebar)}</td>
                              <td className={td}>{row.status ? tr(states[row.status]) : "—"}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
              {view === "pay" && withMoney && (
                <>
                  {canEdit && !locked(level) && (
                    <div className="flex flex-wrap gap-2">
                      {editButton("Расценки", () => setDialog("rate"))}
                      {editButton("Добавить выплату", () => setDialog("payout"), Plus)}
                    </div>
                  )}
                  {data.rates == null || data.payouts == null ? (
                    <p role="alert">{tr("Часть данных недоступна")}</p>
                  ) : (
                    <>
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[650px] text-left">
                          <thead>
                            <tr>
                              {[
                                "Уровень",
                                "Бригада",
                                "Расценка за м³",
                                "Начислено",
                                "Выдано",
                                "Остаток",
                              ].map((h) => (
                                <th key={h} className={td}>
                                  {tr(h)}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {Array.from({ length: floorCount }, (_, floor) => {
                              const rateRow = data.rates?.find((r) => r.level === floor),
                                money = floorAccrual(rows, rateRow, data.payouts ?? [], floor);
                              return (
                                <tr key={floor}>
                                  <th className={td}>{name(floor)}</th>
                                  <td className={td}>{rateRow?.brigade || "—"}</td>
                                  <td className={td}>
                                    {rateRow ? formatMoney(rateRow.labour_rate) : "—"}
                                  </td>
                                  <td className={td}>
                                    {money.accrued == null ? "—" : formatMoney(money.accrued)}
                                  </td>
                                  <td className={td}>{formatMoney(money.paid)}</td>
                                  <td className={td}>
                                    {money.balance == null ? "—" : formatMoney(money.balance)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      <h3 className="font-semibold">{tr("Журнал выплат")}</h3>
                      {data.payouts.map((row) => (
                        <div
                          key={row.id}
                          className="flex flex-wrap items-center gap-3 border-b border-border py-2 text-sm"
                        >
                          <span>{formatDate(row.payment_date)}</span>
                          <span>{name(row.level)}</span>
                          <strong>{formatMoney(row.amount)}</strong>
                          <span className="text-muted-foreground" data-testid="payout-posted">
                            {row.expense_id
                              ? tr(row.cash_operation_id ? "В расходах и кассе" : "В расходах")
                              : tr("Только журнал")}
                          </span>
                          <span className="min-w-0 flex-1 break-words">{row.note}</span>
                          {canEdit && !locked(row.level) && (
                            <Button
                              size="icon"
                              variant="ghost"
                              title={tr("Удалить")}
                              aria-label={tr("Удалить")}
                              disabled={busy}
                              onClick={() => {
                                if (window.confirm(tr("Удалить запись?")))
                                  void run(() =>
                                    removeRow({
                                      data: {
                                        project_id: projectId,
                                        id: row.id,
                                        table: "construction_payouts",
                                      },
                                    }),
                                  );
                              }}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      ))}
                    </>
                  )}
                </>
              )}
            </>
          )}
        </section>
      )}
      <Dialog
        open={dialog != null}
        onOpenChange={(open) => {
          if (!open && !busy) setDialog(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {tr(
                dialog === "level"
                  ? "Настройки уровня"
                  : dialog === "delivery"
                    ? "Накладная"
                    : dialog === "rate"
                      ? "Расценки"
                      : dialog === "payout"
                        ? "Выплата"
                        : "Новый элемент",
              )}
            </DialogTitle>
          </DialogHeader>
          {dialog === "level" && (
            <LevelForm
              name={data?.levels?.find((r) => r.level === level)?.label ?? ""}
              locked={locked(level)}
              busy={busy}
              onSave={(label, locked) =>
                void run(() => saveLevel({ data: { project_id: projectId, level, label, locked } }))
              }
            />
          )}
          {dialog === "delivery" && (
            <DeliveryForm
              key={delivery?.id ?? "new"}
              row={delivery}
              level={level}
              rates={data?.rates ?? null}
              options={floorOptions}
              busy={busy}
              onSave={(row) =>
                void run(() =>
                  saveDelivery({
                    data: {
                      ...row,
                      project_id: projectId,
                      ...(delivery ? { id: delivery.id } : {}),
                    },
                  }),
                )
              }
            />
          )}
          {dialog === "rate" && (
            <RateForm
              key={level}
              rate={rate}
              busy={busy}
              onSave={(row) =>
                void run(() => saveRate({ data: { ...row, project_id: projectId, level } }))
              }
            />
          )}
          {dialog === "payout" && (
            <PayoutForm
              busy={busy}
              onSave={(row) =>
                void run(() => addPayout({ data: { ...row, project_id: projectId, level } }))
              }
            />
          )}
          {dialog === "new" && (
            <ElementForm
              row={{
                project_id: projectId,
                element_key: `${level}:xnew`,
                level,
                kind: "beams",
                label: "Р-1",
                axes: "",
                concrete: null,
                rebar: null,
                status: "ahead",
                note: "",
              }}
              disabled={busy}
              onSave={(row) =>
                void run(() =>
                  saveElement({
                    data: { ...row, element_key: `${level}:x${crypto.randomUUID()}` },
                  }),
                )
              }
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
function FragmentCells({ values }: { values: React.ReactNode[] }) {
  return (
    <>
      {values.map((v, i) => (
        <td key={i} className={td}>
          {v}
        </td>
      ))}
    </>
  );
}
function Submit({ disabled }: { disabled: boolean }) {
  const { tr } = useT();
  return (
    <Button type="submit" disabled={disabled}>
      <Save className="mr-2 h-4 w-4" />
      {tr("Сохранить")}
    </Button>
  );
}
function ElementForm({
  row,
  disabled,
  onSave,
}: {
  row: ElementRecord;
  disabled: boolean;
  onSave: (row: ElementRecord) => void;
}) {
  const { tr } = useT();
  const [draft, setDraft] = useState(row);
  const [concrete, setConcrete] = useState(row.concrete == null ? "" : String(row.concrete));
  const [rebar, setRebar] = useState(row.rebar == null ? "" : String(row.rebar));
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const result = elementInput.safeParse({
          ...draft,
          concrete: concrete.trim() ? Number(concrete) : null,
          rebar: rebar.trim() ? Number(rebar) : null,
        });
        if (!result.success) {
          toast.error(tr("Проверьте данные"));
          return;
        }
        onSave(result.data);
      }}
    >
      <fieldset disabled={disabled} className="grid gap-3 sm:grid-cols-2">
        <Field
          label={tr("Элемент")}
          value={draft.label}
          required
          onChange={(label) => setDraft({ ...draft, label })}
        />
        <Field
          label={tr("Оси")}
          value={draft.axes}
          onChange={(axes) => setDraft({ ...draft, axes })}
        />
        <Choice
          label={tr("Вид конструкции")}
          value={draft.kind}
          onChange={(kind) => {
            const found = DETAIL_KINDS.find((k) => k === kind);
            if (found) setDraft({ ...draft, kind: found });
          }}
          options={DETAIL_KINDS.map((k) => ({ value: k, label: tr(KIND_NAMES[k]) }))}
        />
        <Field label={tr("Бетон, м³")} value={concrete} type="number" onChange={setConcrete} />
        <Field label={tr("Арматура, т")} value={rebar} type="number" onChange={setRebar} />
        <RebarCalc onUse={(tonnes) => setRebar(String(tonnes))} />
        <div role="group" aria-label={tr("Статус")} className="flex flex-wrap gap-1 sm:col-span-2">
          {(["ahead", "work", "done"] as const).map((status) => (
            <Button
              key={status}
              type="button"
              size="sm"
              variant={draft.status === status ? "default" : "outline"}
              aria-pressed={draft.status === status}
              onClick={() => setDraft({ ...draft, status })}
            >
              {tr(states[status])}
            </Button>
          ))}
        </div>
        <Label className="grid gap-1.5 sm:col-span-2">
          {tr("Состав и расход по чертежу")}
          <Textarea
            value={draft.note}
            maxLength={2000}
            onChange={(e) => setDraft({ ...draft, note: e.target.value })}
          />
        </Label>
      </fieldset>
      <Submit disabled={disabled} />
    </form>
  );
}
function RebarCalc({ onUse }: { onUse: (tonnes: number) => void }) {
  const { tr } = useT();
  const [lines, setLines] = useState<RebarLine[]>([]);
  const [d, setD] = useState("12"),
    [len, setLen] = useState(""),
    [count, setCount] = useState("");
  const total = rebarTonnes(lines);
  return (
    <details className="rounded-md border border-border p-3 text-sm sm:col-span-2">
      <summary className="cursor-pointer font-medium">{tr("Расчёт арматуры по стержням")}</summary>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Field label={tr("Диаметр, мм")} value={d} type="number" onChange={setD} />
        <Field label={tr("Длина, м")} value={len} type="number" onChange={setLen} />
        <Field label={tr("Штук")} value={count} type="number" onChange={setCount} />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            const line = { diameter: Number(d), length: Number(len), count: Number(count) };
            if (!(line.diameter > 0 && line.length > 0 && line.count > 0)) return;
            setLines([...lines, line]);
            setLen("");
            setCount("");
          }}
        >
          <Plus className="mr-2 h-4 w-4" />
          {tr("Добавить стержни")}
        </Button>
        {lines.length > 0 && (
          <>
            <Button type="button" size="sm" variant="ghost" onClick={() => setLines([])}>
              {tr("Очистить")}
            </Button>
            <Button type="button" size="sm" onClick={() => onUse(total)}>
              {tr("Подставить")}: {volume(total, "т")}
            </Button>
          </>
        )}
      </div>
      <RebarDrawingImport onConfirm={rows => setLines(old => [...old, ...rows])} />
      {lines.length > 0 && (
        <ul className="mt-2 space-y-1 text-muted-foreground" data-testid="rebar-lines">
          {lines.map((line, i) => (
            <li key={i}>
              Ø{line.diameter} × {volume(line.length, "м")} × {line.count} ={" "}
              {volume(rebarTonnes([line]), "т")}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
function LevelForm({
  name,
  locked,
  busy,
  onSave,
}: {
  name: string;
  locked: boolean;
  busy: boolean;
  onSave: (label: string, locked: boolean) => void;
}) {
  const { tr } = useT();
  const [label, setLabel] = useState(name),
    [lock, setLock] = useState(locked);
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(label, lock);
      }}
    >
      <Field label={tr("Название уровня")} value={label} onChange={setLabel} />
      <Button type="button" variant="outline" aria-pressed={lock} onClick={() => setLock(!lock)}>
        {lock ? (
          <LockKeyhole className="mr-2 h-4 w-4" />
        ) : (
          <UnlockKeyhole className="mr-2 h-4 w-4" />
        )}
        {tr(lock ? "Закрыты" : "Разрешены")}
      </Button>
      <div>
        <Submit disabled={busy} />
      </div>
    </form>
  );
}
function DeliveryForm({
  row,
  level,
  rates,
  options,
  busy,
  onSave,
}: {
  row: DeliveryRecord | null;
  level: number;
  rates: RateRecord[] | null;
  options: { value: string; label: string }[];
  busy: boolean;
  onSave: (row: {
    level: number | null;
    material: "concrete" | "rebar";
    quantity: number;
    delivery_date: string;
    document: string;
    supplier: string;
    note: string;
    unit_price: number;
    post_to_warehouse: boolean;
  }) => void;
}) {
  const { tr } = useT();
  const [floor, setFloor] = useState(
    row?.level == null ? (row ? "none" : String(level)) : String(row.level),
  );
  const [material, setMaterial] = useState(row?.material === "rebar" ? "rebar" : "concrete");
  const [qty, setQty] = useState(row ? String(row.quantity) : ""),
    [date, setDate] = useState(row?.delivery_date ?? today()),
    [document, setDocument] = useState(row?.document ?? ""),
    [supplier, setSupplier] = useState(row?.supplier ?? ""),
    [note, setNote] = useState(row?.note ?? "");
  const [price, setPrice] = useState(row ? String(row.unit_price) : ""),
    [post, setPost] = useState(row ? row.post_to_warehouse : true);
  const listed = rates?.find((r) => String(r.level) === floor);
  const suggested = listed
    ? Number(material === "rebar" ? listed.rebar_rate : listed.concrete_rate)
    : 0;
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!Number.isFinite(Number(qty)) || Number(qty) <= 0)
          return toast.error(tr("Проверьте данные"));
        onSave({
          level: floor === "none" ? null : Number(floor),
          material: material === "rebar" ? "rebar" : "concrete",
          quantity: Number(qty),
          delivery_date: date,
          document,
          supplier,
          note,
          unit_price: price.trim() ? Number(price) : suggested,
          post_to_warehouse: post,
        });
      }}
    >
      <Choice
        value={floor}
        onChange={setFloor}
        label={tr("Уровень")}
        options={[{ value: "none", label: tr("Без этажа") }, ...options]}
      />
      <Choice
        value={material}
        onChange={setMaterial}
        label={tr("Материал")}
        options={[
          { value: "concrete", label: tr("Бетон, м³") },
          { value: "rebar", label: tr("Арматура, т") },
        ]}
      />
      <Field label={tr("Количество")} value={qty} onChange={setQty} type="number" required />
      <Field label={tr("Дата")} value={date} onChange={setDate} type="date" required />
      <Field label={tr("Накладная")} value={document} onChange={setDocument} />
      <Field label={tr("Поставщик")} value={supplier} onChange={setSupplier} />
      <Field label={tr("Примечание")} value={note} onChange={setNote} />
      <Field
        label={`${tr("Цена за единицу")}${suggested && !price.trim() ? ` (${tr("по расценке")}: ${suggested})` : ""}`}
        value={price}
        onChange={setPrice}
        type="number"
      />
      <Label className="flex items-start gap-2 text-sm font-normal">
        <Checkbox checked={post} onCheckedChange={(v) => setPost(v === true)} />
        <span>
          {tr("Провести через склад")}
          <span className="block text-muted-foreground">
            {tr("Приход на склад и выдача на этот блок запишутся сами, второй раз вносить не нужно")}
          </span>
        </span>
      </Label>
      <Submit disabled={busy} />
    </form>
  );
}
function RateForm({
  rate,
  busy,
  onSave,
}: {
  rate: RateRecord | undefined;
  busy: boolean;
  onSave: (row: Omit<RateRecord, "project_id" | "level">) => void;
}) {
  const { tr } = useT();
  const [concrete, setConcrete] = useState(String(rate?.concrete_rate ?? 0)),
    [rebar, setRebar] = useState(String(rate?.rebar_rate ?? 0)),
    [labour, setLabour] = useState(String(rate?.labour_rate ?? 0)),
    [brigade, setBrigade] = useState(rate?.brigade ?? "");
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({
          concrete_rate: Number(concrete),
          rebar_rate: Number(rebar),
          labour_rate: Number(labour),
          brigade,
        });
      }}
    >
      <Field
        label={tr("Бетон: цена за м³")}
        value={concrete}
        onChange={setConcrete}
        type="number"
        required
      />
      <Field
        label={tr("Арматура: цена за т")}
        value={rebar}
        onChange={setRebar}
        type="number"
        required
      />
      <Field label={tr("Бригада")} value={brigade} onChange={setBrigade} />
      <Field
        label={tr("Расценка за м³")}
        value={labour}
        onChange={setLabour}
        type="number"
        required
      />
      <Submit disabled={busy} />
    </form>
  );
}
function PayoutForm({
  busy,
  onSave,
}: {
  busy: boolean;
  onSave: (row: {
    amount: number;
    payment_date: string;
    note: string;
    post_to_cash: boolean;
  }) => void;
}) {
  const { tr } = useT();
  const [amount, setAmount] = useState(""),
    [date, setDate] = useState(today()),
    [note, setNote] = useState(""),
    [post, setPost] = useState(true);
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (Number(amount) <= 0) return toast.error(tr("Проверьте данные"));
        onSave({ amount: Number(amount), payment_date: date, note, post_to_cash: post });
      }}
    >
      <Field label={tr("Сумма")} value={amount} onChange={setAmount} type="number" required />
      <Field label={tr("Дата")} value={date} onChange={setDate} type="date" required />
      <Field label={tr("Примечание")} value={note} onChange={setNote} />
      <Label className="flex items-start gap-2 text-sm font-normal">
        <Checkbox checked={post} onCheckedChange={(v) => setPost(v === true)} />
        <span>
          {tr("Провести через расходы и кассу")}
          <span className="block text-muted-foreground">
            {tr("Один расход блока и одна операция кассы; в расходы второй раз вносить не нужно")}
          </span>
        </span>
      </Label>
      <Submit disabled={busy} />
    </form>
  );
}
function DrawingImport({
  busy,
  onLabels,
}: {
  busy: boolean;
  onLabels: (labels: string[]) => void;
}) {
  const { tr } = useT();
  const file = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false),
    [labels, setLabels] = useState<string[]>([]);
  const read = async (pdf: File | undefined) => {
    if (!pdf) return;
    if (pdf.size > 20 * 1024 * 1024) {
      toast.error(tr("Файл слишком большой"));
      return;
    }
    setReading(true);
    try {
      const pdfjs = await import("pdfjs-dist");
      const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      const task = pdfjs.getDocument({ data: new Uint8Array(await pdf.arrayBuffer()) });
      const doc = await task.promise;
      let text = "";
      try {
        for (let i = 1; i <= Math.min(doc.numPages, 100); i++) {
          const page = await doc.getPage(i),
            content = await page.getTextContent();
          text += content.items.map((item) => ("str" in item ? item.str : "")).join(" ") + " ";
        }
      } finally {
        await task.destroy();
      }
      const found = drawingLabels(text);
      setLabels(found);
      if (!found.length) toast.error(tr("В PDF не найдены названия элементов"));
    } catch {
      toast.error(tr("Не удалось прочитать PDF"));
    } finally {
      setReading(false);
    }
  };
  return (
    <>
      <input
        ref={file}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={(e) => {
          void read(e.target.files?.[0]);
          e.currentTarget.value = "";
        }}
      />
      <Button
        size="sm"
        variant="outline"
        disabled={busy || reading}
        onClick={() => file.current?.click()}
      >
        <FileUp className="mr-2 h-4 w-4" />
        {tr(reading ? "Загрузка…" : "Названия из PDF")}
      </Button>
      {labels.length > 0 && (
        <div className="w-full">
          <p className="mb-1 text-sm">{tr("Найденные марки")}</p>
          <div className="flex flex-wrap gap-1">
            {labels.map((label) => (
              <Button key={label} size="sm" variant="outline" onClick={() => onLabels([label])}>
                {label}
                <Plus className="ml-1 h-3 w-3" />
              </Button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
function ElementPhotos({
  projectId,
  elementKey,
  canEdit,
}: {
  projectId: string;
  elementKey: string;
  canEdit: boolean;
}) {
  const { tr } = useT();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<"rebar" | "concrete">("rebar");
  const upload = useServerFn(saveElementPhoto),
    remove = useServerFn(deleteElementPhoto);
  const photos = useQuery({
    queryKey: ["element-photos", projectId, elementKey],
    staleTime: 0,
    refetchInterval: 240000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("construction_photos")
        .select("id,photo_path,photo_kind,note,taken_at")
        .eq("project_id", projectId)
        .eq("element_key", elementKey)
        .order("taken_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      if (!data.length) return [];
      const signed = await supabase.storage.from("construction-photos").createSignedUrls(
        data.map((r) => r.photo_path),
        300,
      );
      if (signed.error) throw signed.error;
      return data.map((r, i) => ({
        ...r,
        url: signed.data?.[i]?.signedUrl ? fixStorageUrl(signed.data[i]?.signedUrl ?? "") : null,
      }));
    },
  });
  const send = async (photo: File | undefined) => {
    if (!photo) return;
    setBusy(true);
    try {
      const image = await compressImageFile(photo, { maxSize: 1800, quality: 0.85 });
      await upload({
        data: { project_id: projectId, element_key: elementKey, photo_kind: kind, image, note: "" },
      });
      await qc.invalidateQueries({ queryKey: ["element-photos", projectId, elementKey] });
      toast.success(tr("Сохранено"));
    } catch {
      toast.error(tr("Не удалось сохранить: проверьте данные и доступность этажа"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3 border-t border-border pt-4">
      <h3 className="font-semibold">{tr("Фотоотчёт")}</h3>
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <Choice
            label={tr("Фотоотчёт")}
            value={kind}
            onChange={(v) => setKind(v === "concrete" ? "concrete" : "rebar")}
            options={[
              { value: "rebar", label: tr("Армирование") },
              { value: "concrete", label: tr("Бетон") },
            ]}
          />
          <input
            ref={file}
            className="hidden"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              void send(e.target.files?.[0]);
              e.currentTarget.value = "";
            }}
          />
          <Button variant="outline" size="sm" disabled={busy} onClick={() => file.current?.click()}>
            <Camera className="mr-2 h-4 w-4" />
            {tr("Добавить фото")}
          </Button>
        </div>
      )}
      {photos.isError ? (
        <p role="alert">{tr("Часть данных недоступна")}</p>
      ) : photos.isLoading ? (
        <p role="status">{tr("Загрузка…")}</p>
      ) : !photos.data?.length ? (
        <p className="text-muted-foreground">{tr("Фотографий пока нет")}</p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {photos.data.map((photo) => (
            <figure
              key={photo.id}
              className="min-w-0 overflow-hidden rounded-lg border border-border"
            >
              {photo.url ? (
                <a href={photo.url} target="_blank" rel="noreferrer">
                  <img
                    src={photo.url}
                    alt={tr(photo.photo_kind === "rebar" ? "Армирование" : "Бетон")}
                    className="aspect-4/3 w-full object-cover"
                  />
                </a>
              ) : (
                <p>{tr("Часть данных недоступна")}</p>
              )}
              <figcaption className="flex items-center gap-2 p-2 text-xs">
                <span className="min-w-0 flex-1">
                  {tr(photo.photo_kind === "rebar" ? "Армирование" : "Бетон")} ·{" "}
                  {formatDate(photo.taken_at)}
                </span>
                {canEdit && (
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={busy}
                    title={tr("Удалить")}
                    aria-label={tr("Удалить")}
                    onClick={async () => {
                      if (!window.confirm(tr("Удалить запись?"))) return;
                      setBusy(true);
                      try {
                        await remove({ data: { project_id: projectId, id: photo.id } });
                        await photos.refetch();
                      } catch {
                        toast.error(
                          tr("Не удалось сохранить: проверьте данные и доступность этажа"),
                        );
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}
