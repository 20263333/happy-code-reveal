import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Users,
  Plus,
  Trash2,
  KeyRound,
  Pencil,
  CheckCircle2,
  XCircle,
  Eye,
  EyeOff,
  Sparkles,
  RefreshCw,
  Phone,
  Mail,
  Percent,
  ShieldCheck,
  Zap,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "sonner";
import {
  listCrmManagers,
  createCrmManager,
  updateCrmManager,
  deleteCrmManager,
  distributeLeadsRoundRobin,
} from "@/lib/crm-managers.functions";

type Props = {
  open: boolean;
  onClose: () => void;
};

export function ManagersManagementDialog({ open, onClose }: Props) {
  const qc = useQueryClient();
  const listFn = useServerFn(listCrmManagers);
  const createFn = useServerFn(createCrmManager);
  const updateFn = useServerFn(updateCrmManager);
  const deleteFn = useServerFn(deleteCrmManager);
  const distributeFn = useServerFn(distributeLeadsRoundRobin);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  // Формаи менеҷер
  const [fullname, setFullname] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [percent, setPercent] = useState("0");

  // Модали ивази парол
  const [pwdModalOpen, setPwdModalOpen] = useState(false);
  const [pwdTargetId, setPwdTargetId] = useState<string | null>(null);
  const [pwdTargetName, setPwdTargetName] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["crm-managers-list"],
    queryFn: () => listFn(),
    enabled: open,
  });

  const managers = data?.managers ?? [];
  const unassignedCount = data?.unassigned_count ?? 0;

  const resetForm = () => {
    setEditingId(null);
    setFullname("");
    setEmail("");
    setPassword("");
    setPhone("");
    setPercent("0");
    setShowPassword(false);
    setFormOpen(false);
  };

  const startEdit = (m: any) => {
    setEditingId(m.id);
    setFullname(m.fullname || "");
    setEmail(m.email || "");
    setPassword("");
    setPhone(m.phone || "");
    setPercent(String(m.percent || 0));
    setFormOpen(true);
  };

  const generatePassword = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
    let p = "";
    for (let i = 0; i < 10; i++) {
      p += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setPassword(p);
    setShowPassword(true);
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      const fn = fullname.trim();
      const em = email.trim().toLowerCase();
      const pct = Number(percent) || 0;

      if (!fn) throw new Error("Ному насабро ворид намоед");
      if (!em) throw new Error("Email (логин)-ро ворид намоед");

      if (editingId) {
        await updateFn({
          data: {
            id: editingId,
            fullname: fn,
            email: em,
            phone: phone.trim() || null,
            percent: pct,
          },
        });
      } else {
        const pw = password.trim();
        if (!pw || pw.length < 6) {
          throw new Error("Парол бояд камаш 6 аломат бошад");
        }
        await createFn({
          data: {
            fullname: fn,
            email: em,
            password: pw,
            phone: phone.trim() || null,
            percent: pct,
          },
        });
      }
    },
    onSuccess: () => {
      toast.success(editingId ? "Маълумоти менеҷер нав шуд" : "Менеҷери нав илова шуд");
      resetForm();
      refetch();
      qc.invalidateQueries({ queryKey: ["crm-managers"] });
      qc.invalidateQueries({ queryKey: ["crm-funnel"] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const toggleActiveMut = useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) => {
      await updateFn({ data: { id, is_active } });
    },
    onSuccess: () => {
      toast.success("Ҳолати фаъолии менеҷер нав шуд");
      refetch();
      qc.invalidateQueries({ queryKey: ["crm-managers"] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const deleteMut = useMutation({
    mutationFn: async (id: string) => {
      await deleteFn({ data: { id } });
    },
    onSuccess: () => {
      toast.success("Менеҷер нест карда шуд");
      refetch();
      qc.invalidateQueries({ queryKey: ["crm-managers"] });
      qc.invalidateQueries({ queryKey: ["crm-funnel"] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const changePwdMut = useMutation({
    mutationFn: async () => {
      const pw = newPassword.trim();
      if (!pwdTargetId) return;
      if (!pw || pw.length < 6) {
        throw new Error("Парол бояд камаш 6 аломат бошад");
      }
      await updateFn({ data: { id: pwdTargetId, password: pw } });
    },
    onSuccess: () => {
      toast.success("Парол бомуваффақият иваз шуд");
      setPwdModalOpen(false);
      setPwdTargetId(null);
      setNewPassword("");
    },
    onError: (err: any) => toast.error(err.message),
  });

  const distributeMut = useMutation({
    mutationFn: async () => {
      const res = await distributeFn();
      return res.count;
    },
    onSuccess: (count) => {
      toast.success(`${count} лид байни менеҷерони фаъол баробар тақсим карда шуд`);
      refetch();
      qc.invalidateQueries({ queryKey: ["crm-funnel"] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-xl">Дастаи менеҷерони фурӯш</DialogTitle>
                <DialogDescription>
                  Иловаи менеҷерон бо логин ва парол, ва тақсимоти баробари лидҳо (Round-Robin)
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {/* Панели омор ва амалҳои болоӣ */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 p-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge variant="outline" className="gap-1 bg-background font-normal">
                <Users className="h-3.5 w-3.5 text-primary" />
                Ҳамагӣ: <strong>{managers.length}</strong>
              </Badge>
              <Badge variant="outline" className="gap-1 bg-background font-normal">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Фаъол: <strong>{managers.filter((m) => m.is_active).length}</strong>
              </Badge>
              {unassignedCount > 0 && (
                <Badge variant="secondary" className="gap-1 font-normal text-amber-700">
                  <Zap className="h-3.5 w-3.5" />
                  Лидҳои бесоҳиб: <strong>{unassignedCount}</strong>
                </Badge>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => distributeMut.mutate()}
                disabled={distributeMut.isPending || managers.filter((m) => m.is_active).length === 0}
                className="gap-1.5"
                title="Ҳамаи лидҳои бесоҳибро баробар байни менеҷерон тақсим мекунад"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${distributeMut.isPending ? "animate-spin" : ""}`} />
                Баробар тақсим кардан {unassignedCount > 0 ? `(${unassignedCount})` : ""}
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  resetForm();
                  setFormOpen(true);
                }}
                className="gap-1.5"
              >
                <Plus className="h-4 w-4" />
                Иловаи менеҷер
              </Button>
            </div>
          </div>

          {/* Шарҳи худкори тақсимот ва огоҳинома */}
          <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs leading-relaxed text-muted-foreground">
            <div className="flex items-start gap-2">
              <Sparkles className="mt-0.5 h-4 w-4 flex-shrink-0 text-primary" />
              <div>
                <strong className="text-foreground">Тақсимоти автоматӣ ва огоҳиномаи телефон:</strong>{" "}
                Ҳангоми омадани паёми нав аз WhatsApp, система лидро ба таври худкор ва баробар ба яке аз
                менеҷерони фаъол пайваст мекунад. Ба экрани телефони менеҷер фавран огоҳинома бо садо меравад.
              </div>
            </div>
          </div>

          {/* Формаи илова ё таҳрири менеҷер */}
          {formOpen && (
            <Card className="border-primary/40 bg-card shadow-sm">
              <CardContent className="space-y-4 pt-4">
                <div className="flex items-center justify-between border-b pb-2">
                  <h3 className="font-semibold text-foreground">
                    {editingId ? "Таҳрири маълумоти менеҷер" : "Иловаи менеҷери нав"}
                  </h3>
                  <Button variant="ghost" size="sm" onClick={resetForm}>
                    Бекор кардан
                  </Button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs">
                      Ному насаб <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      placeholder="Масалан: Фирӯз Салимов"
                      value={fullname}
                      onChange={(e) => setFullname(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">
                      Email (Логин барои даромад) <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      type="email"
                      placeholder="firuz@binosoz.tj"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>

                  {!editingId && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs">
                          Парол барои даромад <span className="text-destructive">*</span>
                        </Label>
                        <button
                          type="button"
                          onClick={generatePassword}
                          className="text-[11px] text-primary hover:underline"
                        >
                          Генератсияи парол
                        </button>
                      </div>
                      <div className="relative">
                        <Input
                          type={showPassword ? "text" : "password"}
                          placeholder="Камаш 6 аломат"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="pr-9"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label className="text-xs">Рақами телефон (ихтиёрӣ)</Label>
                    <Input
                      placeholder="+992 900 12 34 56"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Фоиз аз фурӯш (комиссия, %)</Label>
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      step="0.1"
                      placeholder="0"
                      value={percent}
                      onChange={(e) => setPercent(e.target.value)}
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="outline" size="sm" onClick={resetForm}>
                    Бекор кардан
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => saveMut.mutate()}
                    disabled={saveMut.isPending}
                  >
                    {saveMut.isPending ? "Сабт шуда истодааст..." : editingId ? "Нав кардан" : "Илова кардан"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Рӯйхати менеҷерон */}
          <div className="space-y-2">
            {isLoading ? (
              <div className="py-8 text-center text-sm text-muted-foreground">Боргирӣ шуда истодааст...</div>
            ) : managers.length === 0 ? (
              <div className="rounded-lg border border-dashed py-8 text-center">
                <Users className="mx-auto h-8 w-8 text-muted-foreground/60" />
                <p className="mt-2 text-sm font-medium">Ҳанӯз ягон менеҷер илова нашудааст</p>
                <p className="text-xs text-muted-foreground">
                  Барои тақсими баробари лидҳо тугмаи «Иловаи менеҷер»-ро пахш намоед
                </p>
              </div>
            ) : (
              managers.map((m: any) => (
                <div
                  key={m.id}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 transition-colors ${
                    m.is_active ? "bg-card" : "bg-muted/40 opacity-75"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full font-semibold ${
                        m.is_active ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {m.fullname
                        ?.split(" ")
                        .map((s: string) => s[0])
                        .join("")
                        .slice(0, 2)
                        .toUpperCase() || "?"}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-foreground">{m.fullname}</span>
                        {m.percent > 0 && (
                          <Badge variant="outline" className="text-[10px]">
                            {m.percent}%
                          </Badge>
                        )}
                        <Badge
                          variant={m.is_active ? "secondary" : "outline"}
                          className={`text-[10px] ${
                            m.is_active ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "text-muted-foreground"
                          }`}
                        >
                          {m.is_active ? "Фаъол (лид мегирад)" : "Ғайрифаъол"}
                        </Badge>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                        {m.email && (
                          <span className="flex items-center gap-1">
                            <Mail className="h-3 w-3" />
                            {m.email}
                          </span>
                        )}
                        {m.phone && (
                          <span className="flex items-center gap-1">
                            <Phone className="h-3 w-3" />
                            {m.phone}
                          </span>
                        )}
                        <span className="text-primary font-medium">
                          {m.active_leads_count ?? 0} лиди фаъол
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1.5 pr-2">
                      <Label htmlFor={`active-${m.id}`} className="text-xs text-muted-foreground">
                        Фаъол
                      </Label>
                      <Switch
                        id={`active-${m.id}`}
                        checked={!!m.is_active}
                        onCheckedChange={(checked) =>
                          toggleActiveMut.mutate({ id: m.id, is_active: checked })
                        }
                      />
                    </div>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setPwdTargetId(m.id);
                        setPwdTargetName(m.fullname);
                        setNewPassword("");
                        setPwdModalOpen(true);
                      }}
                      title="Ивази парол"
                      className="h-8 w-8 p-0"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                    </Button>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => startEdit(m)}
                      title="Таҳрир"
                      className="h-8 w-8 p-0"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        if (confirm(`Менеҷер «${m.fullname}» нест карда шавад?`)) {
                          deleteMut.mutate(m.id);
                        }
                      }}
                      title="Нест кардан"
                      className="h-8 w-8 p-0 text-destructive hover:bg-destructive/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>

          <DialogFooter className="mt-4 border-t pt-3">
            <Button variant="outline" onClick={onClose}>
              Маҳкам кардан
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Модали ивази пароли менеҷер */}
      <Dialog open={pwdModalOpen} onOpenChange={setPwdModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Ивази пароли менеҷер</DialogTitle>
            <DialogDescription>
              Пароли нав барои «<strong>{pwdTargetName}</strong>»
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Пароли нав (камаш 6 аломат)</Label>
              <Input
                type="text"
                placeholder="Пароли навро ворид намоед"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setPwdModalOpen(false)}>
              Бекор кардан
            </Button>
            <Button
              onClick={() => changePwdMut.mutate()}
              disabled={changePwdMut.isPending || newPassword.trim().length < 6}
            >
              {changePwdMut.isPending ? "Сабт..." : "Сабти парол"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
