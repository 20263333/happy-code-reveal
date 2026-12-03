import { useState, useEffect, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, Car, Plus, DollarSign, Building2, User } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SuccessSplash } from "@/components/success-splash";
import { PassportCapture } from "@/components/passport-capture";
import { clearPassportPrefill, dataUrlToBlob, peekPassportPrefill } from "@/lib/passport-prefill";

import type { PassportExtractResult } from "@/lib/passport.functions";
import { getNextSaleNumber } from "@/lib/sale-number";
import { usePrefs } from "@/lib/preferences";
import { useAuth } from "@/hooks/use-auth";
import { useT } from "@/lib/i18n";
import { toast } from "sonner";

export function NewBarterButton({
  projectId,
  floors: initialFloors,
  currency = "TJS",
  onAdded,
  buttonLabel = "Муомилоти бартерӣ",
  variant = "outline",
  className,
}: {
  projectId?: string;
  floors?: any[];
  currency?: string;
  onAdded?: () => void;
  buttonLabel?: string;
  variant?: "default" | "outline";
  className?: string;
}) {
  const { tr } = useT();
  const { formatMoney, currency: prefCurrency } = usePrefs();
  const activeCurrency = currency || prefCurrency || "TJS";
  const { user, companyId, isOwner, isAccountant, isManager } = useAuth();
  const staffOnly = !isOwner && !isAccountant && !isManager;
  const qc = useQueryClient();

  const [open, setOpen] = useState(false);
  const [splash, setSplash] = useState(false);

  // Интихоби лоиҳа ва блок (агар projectId муайян набошад)
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projectId || "");
  const [selectedBlockId, setSelectedBlockId] = useState<string>("");

  const { data: allProjects = [] } = useQuery({
    queryKey: ["all-projects-for-barter-dialog", companyId],
    queryFn: async () => {
      if (!companyId) return [];
      const { data } = await supabase
        .from("projects")
        .select("id, name, parent_id")
        .eq("company_id", companyId)
        .order("name");
      return data ?? [];
    },
    enabled: !projectId && !!companyId && open,
  });

  const parentProjects = useMemo(() => allProjects.filter((p: any) => !p.parent_id), [allProjects]);
  const blockOptions = useMemo(
    () => allProjects.filter((p: any) => p.parent_id === selectedProjectId),
    [allProjects, selectedProjectId]
  );

  const activeTargetProjectId = useMemo(() => {
    if (projectId) return projectId;
    if (blockOptions.length > 0) return selectedBlockId || "";
    return selectedProjectId || "";
  }, [projectId, blockOptions, selectedBlockId, selectedProjectId]);

  // Боргирии ошёнаҳо ва хонаҳо агар initialFloors дода нашуда бошад
  const { data: fetchedFloors = [] } = useQuery({
    queryKey: ["floors-for-barter-dialog", activeTargetProjectId],
    queryFn: async () => {
      if (!activeTargetProjectId) return [];
      const { data, error } = await supabase
        .from("floors")
        .select("*, apartments(*)")
        .eq("project_id", activeTargetProjectId)
        .order("floor_number");
      if (error) throw error;
      return data ?? [];
    },
    enabled: !initialFloors && !!activeTargetProjectId && open,
  });

  const floors = initialFloors || fetchedFloors;

  // Муштарӣ
  const [fullname, setFullname] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [middleName, setMiddleName] = useState("");
  const [phone, setPhone] = useState("");
  const [passport, setPassport] = useState("");
  const [address, setAddress] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [gender, setGender] = useState("");
  const [nationality, setNationality] = useState("");
  const [passportSeries, setPassportSeries] = useState("");
  const [passportNumber, setPassportNumber] = useState("");
  const [personalId, setPersonalId] = useState("");
  const [passportIssuedBy, setPassportIssuedBy] = useState("");
  const [passportIssuedDate, setPassportIssuedDate] = useState("");
  const [passportExpiryDate, setPassportExpiryDate] = useState("");
  const [inn, setInn] = useState("");
  const [salesManagerId, setSalesManagerId] = useState("");
  const [passportFrontFile, setPassportFrontFile] = useState<File | null>(null);
  const [passportBackFile, setPassportBackFile] = useState<File | null>(null);


  // Квартира
  const [floorId, setFloorId] = useState("");
  const [apartmentId, setApartmentId] = useState("");
  const [salePricePerM2, setSalePricePerM2] = useState("");
  const [plan, setPlan] = useState<"cash" | "6" | "12" | "18" | "24" | "36" | "custom">("cash");
  const [customMonths, setCustomMonths] = useState("");
  const [deadline, setDeadline] = useState("");

  // Воситаи нақлиёт (аз рӯи техпаспорт)
  const [stateNumber, setStateNumber] = useState("");
  const [brandModel, setBrandModel] = useState("");
  const [carVin, setCarVin] = useState("");
  const [carYear, setCarYear] = useState("");
  const [carColor, setCarColor] = useState("");
  const [carBodyType, setCarBodyType] = useState("Сабукрав (седан)");
  const [carEngineType, setCarEngineType] = useState("Бензин");
  const [carOwnerName, setCarOwnerName] = useState("");
  const [carAddress, setCarAddress] = useState("");
  const [carRegReason, setCarRegReason] = useState("");
  const [carIssuedBy, setCarIssuedBy] = useState("");
  const [carIssuedDate, setCarIssuedDate] = useState("");

  // Арзишҳо
  const [carEstimatedValue, setCarEstimatedValue] = useState("");
  const [extraCashPaid, setExtraCashPaid] = useState("");
  const [barterNotes, setBarterNotes] = useState("");

  // Файлҳои техпаспорт ва мошин
  const [carPhotoFile, setCarPhotoFile] = useState<File | null>(null);
  const [techPassportFile, setTechPassportFile] = useState<File | null>(null);

  const { data: salesManagers = [] } = useQuery({
    queryKey: ["sales-managers"],
    queryFn: async () =>
      (await (supabase as any)
        .from("sales_team_members")
        .select("id, fullname, percent, is_active")
        .eq("is_active", true)
        .order("fullname")).data ?? [],
    enabled: open,
  });
  const selectedManager = salesManagers.find((m: any) => m.id === salesManagerId);

  const selectedFloor = floors.find((f: any) => f.id === floorId);
  const availableApts = (selectedFloor?.apartments ?? []).filter((a: any) => a.status === "empty");
  const selectedApt = availableApts.find((a: any) => a.id === apartmentId);

  const aptArea = Number(selectedApt?.area ?? 0);
  const basePerM2 = aptArea > 0 ? Math.round((Number(selectedApt?.price ?? 0) / aptArea) * 100) / 100 : 0;

  useEffect(() => {
    if (selectedApt) setSalePricePerM2(String(basePerM2 || ""));
    else setSalePricePerM2("");
  }, [apartmentId]);

  const perM2 = Number(salePricePerM2 || 0);
  const price = aptArea > 0 && perM2 > 0
    ? Math.round(aptArea * perM2 * 100) / 100
    : Number(selectedApt?.price ?? 0);

  const carValue = Number(carEstimatedValue || 0);
  const extraCash = Number(extraCashPaid || 0);
  const totalDown = carValue + extraCash;

  const months = plan === "cash" ? 0 : plan === "custom" ? Math.max(0, Math.floor(Number(customMonths || 0))) : Number(plan);
  const remaining = Math.max(price - totalDown, 0);
  const monthly = months > 0 && remaining > 0 ? remaining / months : 0;

  const applyPassportParsed = (
    parsed: PassportExtractResult,
    files?: { front: File | null; back: File | null }
  ) => {
    if (parsed.fullname) setFullname(parsed.fullname);
    if (parsed.first_name) setFirstName(parsed.first_name);
    if (parsed.last_name) setLastName(parsed.last_name);
    if (parsed.middle_name) setMiddleName(parsed.middle_name);
    const combinedName = parsed.fullname || [parsed.last_name, parsed.first_name, parsed.middle_name].filter(Boolean).join(" ");
    if (combinedName && !fullname) setFullname(combinedName);
    if (parsed.birth_date) setBirthDate(parsed.birth_date);
    if (parsed.gender) setGender(parsed.gender);
    if (parsed.nationality) setNationality(parsed.nationality);
    if (parsed.passport_series) setPassportSeries(parsed.passport_series);
    if (parsed.passport_number) setPassportNumber(parsed.passport_number);
    const passportText = [parsed.passport_series, parsed.passport_number].filter(Boolean).join(" ");
    if (passportText) setPassport(passportText);
    if (parsed.personal_id) setPersonalId(parsed.personal_id);
    if (parsed.passport_issued_by) setPassportIssuedBy(parsed.passport_issued_by);
    if (parsed.issuing_authority && !parsed.passport_issued_by) setPassportIssuedBy(parsed.issuing_authority);
    if (parsed.passport_issued_date) setPassportIssuedDate(parsed.passport_issued_date);
    if (parsed.passport_expiry_date) setPassportExpiryDate(parsed.passport_expiry_date);
    if (parsed.inn) setInn(String(parsed.inn).replace(/\D/g, "").slice(0, 9));
    if (parsed.address) setAddress(parsed.address);
    if (files?.front) setPassportFrontFile(files.front);
    if (files?.back) setPassportBackFile(files.back);
  };

  const applyScannerPrefill = (silent = false) => {
    const p = peekPassportPrefill();
    if (!p) {
      if (!silent) toast.info("Натиҷаи скани паспорт ёфт нашуд");
      return;
    }
    if (p.fullname) setFullname(p.fullname);
    if (p.first_name) setFirstName(p.first_name);
    if (p.last_name) setLastName(p.last_name);
    if (p.middle_name) setMiddleName(p.middle_name);
    if (p.birth_date) setBirthDate(p.birth_date);
    if (p.gender) setGender(p.gender);
    if (p.nationality) setNationality(p.nationality);
    if (p.passport_series) setPassportSeries(p.passport_series);
    if (p.passport_number) setPassportNumber(p.passport_number);
    const passText = [p.passport_series, p.passport_number].filter(Boolean).join(" ");
    if (passText) setPassport(passText);
    if (p.personal_id) setPersonalId(p.personal_id);
    if (p.passport_issued_by) setPassportIssuedBy(p.passport_issued_by);
    if (p.passport_issued_date) setPassportIssuedDate(p.passport_issued_date);
    if (p.passport_expiry_date) setPassportExpiryDate(p.passport_expiry_date);
    if (p.address) setAddress(p.address);
    if (p.image) {
      try {
        const blob = dataUrlToBlob(p.image);
        setPassportFrontFile(new File([blob], "passport-front.jpg", { type: blob.type || "image/jpeg" }));
      } catch { /* ignore */ }
    }
    clearPassportPrefill();
    toast.success("Маълумоти паспорт аз сканер гузошта шуд");
  };

  useEffect(() => {
    if (!open) return;
    applyScannerPrefill(true);
    const onFocus = () => applyScannerPrefill(true);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const addBarterSale = useMutation({
    mutationFn: async () => {
      const targetProjId = activeTargetProjectId;
      if (!targetProjId) throw new Error("Лоиҳа ё блокро интихоб кунед");
      const finalFullname = fullname.trim() || [lastName.trim(), firstName.trim(), middleName.trim()].filter(Boolean).join(" ");
      if (!finalFullname) throw new Error("Номи пурраи муштарӣ ҳатмист");
      if (!selectedApt) throw new Error("Хонаро интихоб кунед");
      if (carValue <= 0) throw new Error("Арзиши қабули мошинро ворид кунед");

      const { data: proj } = await (supabase as any)
        .from("projects")
        .select("company_id")
        .eq("id", targetProjId)
        .maybeSingle();
      const effectiveCompanyId = companyId || proj?.company_id || null;

      // 1. Боргирии файлҳои техпаспорт ва мошин
      let carPhotoUrl: string | null = null;
      let techPassportUrl: string | null = null;

      if (carPhotoFile) {
        const ext = carPhotoFile.name.split(".").pop() || "jpg";
        const path = `cars/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
        const { data: up } = await supabase.storage.from("barter-docs").upload(path, carPhotoFile, { upsert: true });
        if (up) {
          const { data: pub } = supabase.storage.from("barter-docs").getPublicUrl(up.path);
          carPhotoUrl = pub?.publicUrl || up.path;
        }
      }

      if (techPassportFile) {
        const ext = techPassportFile.name.split(".").pop() || "jpg";
        const path = `tech-passports/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
        const { data: up } = await supabase.storage.from("barter-docs").upload(path, techPassportFile, { upsert: true });
        if (up) {
          const { data: pub } = supabase.storage.from("barter-docs").getPublicUrl(up.path);
          techPassportUrl = pub?.publicUrl || up.path;
        }
      }

      // Боргирии суратҳои шиноснома (агар аз сканер бошанд)
      let frontPath: string | null = null;
      let backPath: string | null = null;
      if (effectiveCompanyId && (passportFrontFile || passportBackFile)) {
        const ts = Date.now();
        const tmpId = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(ts);
        if (passportFrontFile) {
          const p = `${effectiveCompanyId}/${tmpId}/front-${ts}.jpg`;
          const { error } = await supabase.storage.from("customer-passports").upload(p, passportFrontFile, { contentType: passportFrontFile.type || "image/jpeg", upsert: false });
          if (!error) frontPath = p;
        }
        if (passportBackFile) {
          const p = `${effectiveCompanyId}/${tmpId}/back-${ts}.jpg`;
          const { error } = await supabase.storage.from("customer-passports").upload(p, passportBackFile, { contentType: passportBackFile.type || "image/jpeg", upsert: false });
          if (!error) backPath = p;
        }
      }

      // 2. Сабти муштарӣ дар customers
      const { data: customer, error: cErr } = await (supabase as any).from("customers").insert({
        company_id: effectiveCompanyId,
        fullname: finalFullname,
        first_name: firstName.trim() || null,
        last_name: lastName.trim() || null,
        middle_name: middleName.trim() || null,
        phone: phone.trim() || null,
        passport: passport.trim() || (passportSeries && passportNumber ? `${passportSeries} ${passportNumber}` : null),
        address: address.trim() || null,
        notes: barterNotes.trim() ? `Бартер: ${brandModel} (${stateNumber}) · ${barterNotes.trim()}` : `Бартер: ${brandModel} (${stateNumber})`,
        birth_date: birthDate || null,
        gender: gender || null,
        nationality: nationality || null,
        passport_series: passportSeries.toUpperCase() || null,
        passport_number: passportNumber || null,
        personal_id: personalId || null,
        passport_issued_by: passportIssuedBy || null,
        issuing_authority: passportIssuedBy || null,
        passport_issued_date: passportIssuedDate || null,
        passport_expiry_date: passportExpiryDate || null,
        inn: inn ? inn.replace(/\D/g, "").slice(0, 9) : null,
        passport_front_path: frontPath,
        passport_back_path: backPath,
      }).select().single();
      if (cErr) throw cErr;

      const saleStatus = remaining <= 0 ? "sold" : "installment";
      let computedDeadline = deadline || null;
      if (!computedDeadline && months > 0) {
        const d = new Date();
        d.setMonth(d.getMonth() + 1);
        computedDeadline = d.toISOString().slice(0, 10);
      }

      const finalSaleNumber = await getNextSaleNumber(supabase, { companyId: effectiveCompanyId, projectId: targetProjId });

      // 3. Сабти шартнома дар sales
      const { data: sale, error: sErr } = await (supabase as any).from("sales").insert({
        company_id: effectiveCompanyId,
        project_id: targetProjId,
        apartment_id: selectedApt.id,
        customer_id: customer.id,
        full_price: price,
        area_snapshot: aptArea || null,
        base_price_per_m2: basePerM2 || null,
        sale_price_per_m2: perM2 || basePerM2 || null,
        paid_amount: 0,
        payment_deadline: computedDeadline,
        installment_months: months,
        created_by: user?.id,
        currency,
        status: saleStatus,
        sale_number: finalSaleNumber,
        sales_manager_id: salesManagerId || null,
        commission_percent: selectedManager ? Number(selectedManager.percent || 0) : 0,
        commission_amount: selectedManager
          ? Math.round(price * Number(selectedManager.percent || 0)) / 100
          : 0,
      }).select().single();
      if (sErr) throw sErr;

      // 4. Пардохти бартер (пули қабули мошин)
      const payStatus = staffOnly ? "pending" : "confirmed";
      const { error: pErr1 } = await (supabase as any).from("payments").insert({
        sale_id: sale.id,
        amount: carValue,
        payment_method: "barter",
        note: `Бартер: ${brandModel || 'Мошин'} (${stateNumber || 'бе рақам'})`,
        created_by: user?.id,
        currency,
        status: payStatus,
      });
      if (pErr1) console.error("Payment insert error:", pErr1);

      // 5. Агар пули нақди иловагӣ бошад
      if (extraCash > 0) {
        const { error: pErr2 } = await (supabase as any).from("payments").insert({
          sale_id: sale.id,
          amount: extraCash,
          payment_method: "cash",
          note: `Пардохти нақдӣ ҳангоми созиши бартерӣ (${brandModel || 'мошин'})`,
          created_by: user?.id,
          currency,
          status: payStatus,
        });
        if (pErr2) console.error("Cash payment insert error:", pErr2);
      }

      // 6. Ҷадвали рассрочка агар бақия бошад
      if (months > 0 && remaining > 0) {
        const rows: any[] = [];
        const monthlyAmt = Math.round(remaining / months);
        const baseDate = new Date();
        baseDate.setMonth(baseDate.getMonth() + 1);
        for (let i = 0; i < months; i++) {
          const d = new Date(baseDate);
          d.setMonth(d.getMonth() + i);
          rows.push({
            sale_id: sale.id,
            due_date: d.toISOString().slice(0, 10),
            amount: i === months - 1 ? remaining - monthlyAmt * (months - 1) : monthlyAmt,
          });
        }
        await (supabase as any).from("payment_schedule").insert(rows);
      }

      // 7. Сабти муомилаи бартерӣ дар barter_deals бо тамоми маълумоти техпаспорт
      const { error: bErr } = await (supabase as any).from("barter_deals").insert({
        company_id: effectiveCompanyId,
        project_id: targetProjId,
        apartment_id: selectedApt.id,
        sale_id: sale.id,
        customer_id: customer.id,
        client_name: finalFullname,
        client_phone: phone.trim() || null,
        asset_type: "car",
        asset_name: `${brandModel || 'Авто'} (${stateNumber || 'бе рақам'})`,
        brand_model: brandModel.trim() || null,
        state_number: stateNumber.trim() || null,
        estimated_value: carValue,
        property_value: price,
        cash_paid: extraCash,
        remaining,
        status: "in_stock",
        car_vin: carVin.trim().toUpperCase() || null,
        car_year: carYear ? parseInt(carYear, 10) : null,
        car_color: carColor.trim() || null,
        car_body_type: carBodyType || null,
        car_engine_type: carEngineType || null,
        car_owner_name: carOwnerName.trim() || null,
        car_address: carAddress.trim() || null,
        car_registration_reason: carRegReason.trim() || null,
        car_issued_by: carIssuedBy.trim() || null,
        car_issued_date: carIssuedDate || null,
        car_photo_url: carPhotoUrl,
        tech_passport_photo_url: techPassportUrl,
        note: barterNotes.trim() || null,
      });
      if (bErr) console.error("Barter deal insert warning:", bErr);

      // 8. Квартираро ба фурӯхташуда ё рассрочка мегузорем
      await (supabase as any).from("apartments").update({ status: saleStatus }).eq("id", selectedApt.id);
    },
    onSuccess: () => {
      setSplash(true);
      setOpen(false);
      // Reset form
      setFullname(""); setFirstName(""); setLastName(""); setMiddleName("");
      setGender(""); setPhone(""); setNationality(""); setBirthDate("");
      setPassportSeries(""); setPassportNumber(""); setPersonalId("");
      setPassportIssuedBy(""); setPassportIssuedDate(""); setPassportExpiryDate("");
      setPassport(""); setInn(""); setAddress("");
      setPassportFrontFile(null); setPassportBackFile(null);
      setFloorId(""); setApartmentId(""); setSalesManagerId(""); setSalePricePerM2("");
      setStateNumber(""); setBrandModel(""); setCarVin(""); setCarYear(""); setCarColor("");
      setCarOwnerName(""); setCarAddress(""); setCarRegReason(""); setCarIssuedBy(""); setCarIssuedDate("");
      setCarEstimatedValue(""); setExtraCashPaid(""); setBarterNotes("");
      setCarPhotoFile(null); setTechPassportFile(null);
      if (!projectId) {
        setSelectedProjectId("");
        setSelectedBlockId("");
      }

      qc.invalidateQueries({ queryKey: ["barter-deals"] });
      qc.invalidateQueries({ queryKey: ["dashboard-barter"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats-v2"] });
      qc.invalidateQueries({ queryKey: ["project-sales"] });
      qc.invalidateQueries({ queryKey: ["floors"] });
      qc.invalidateQueries({ queryKey: ["payments"] });

      toast.success("Муомилоти бартерӣ бо муваффақият сабт шуд");
      onAdded?.();
    },
    onError: (err: any) => {
      console.error("Barter sale error:", err);
      toast.error(err?.message || "Хатогӣ ҳангоми сабти бартер");
    },
  });

  return (
    <>
      <SuccessSplash open={splash} onDone={() => setSplash(false)} title="Муомилоти бартерӣ бо муваффақият сабт шуд!" />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button
            variant={variant}
            className={className || "border-primary/40 text-primary hover:bg-primary/10 font-medium"}
          >
            <ArrowLeftRight className="mr-2 h-4 w-4" />
            {buttonLabel}
          </Button>
        </DialogTrigger>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex items-center gap-2">
              <ArrowLeftRight className="h-5 w-5 text-primary" />
              <DialogTitle>Муомилоти нави бартерӣ (Ивази хона ба мошин)</DialogTitle>
            </div>
          </DialogHeader>

          <div className="space-y-6 py-2">
            {/* 1. Интихоби лоиҳа ва хона */}
            <div className="space-y-3 rounded-lg border border-border bg-card p-4">
              <h3 className="font-semibold text-sm flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/20 text-xs text-primary font-bold">1</span>
                Интихоби лоиҳа ва хона
              </h3>

              {!projectId && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-3 border-b border-border">
                  <div className="space-y-1">
                    <Label>Лоиҳа (ЖК) *</Label>
                    <Select
                      value={selectedProjectId}
                      onValueChange={(v) => {
                        setSelectedProjectId(v);
                        setSelectedBlockId("");
                        setFloorId("");
                        setApartmentId("");
                      }}
                    >
                      <SelectTrigger><SelectValue placeholder="Интихоби лоиҳа" /></SelectTrigger>
                      <SelectContent>
                        {parentProjects.map((p: any) => (
                          <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {blockOptions.length > 0 && (
                    <div className="space-y-1">
                      <Label>Блок *</Label>
                      <Select
                        value={selectedBlockId}
                        onValueChange={(v) => {
                          setSelectedBlockId(v);
                          setFloorId("");
                          setApartmentId("");
                        }}
                      >
                        <SelectTrigger><SelectValue placeholder="Интихоби блок" /></SelectTrigger>
                        <SelectContent>
                          {blockOptions.map((b: any) => (
                            <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Ошёна *</Label>
                  <Select
                    value={floorId}
                    onValueChange={(v) => { setFloorId(v); setApartmentId(""); }}
                    disabled={!activeTargetProjectId || floors.length === 0}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={!activeTargetProjectId ? "Аввал лоиҳаро интихоб кунед" : "Интихоби ошёна"} />
                    </SelectTrigger>
                    <SelectContent>
                      {floors.map((f: any) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.floor_number} ошёна ({f.apartments?.filter((a: any) => a.status === "empty").length || 0} холӣ)
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Хона (квартира) *</Label>
                  <Select value={apartmentId} onValueChange={setApartmentId} disabled={!floorId}>
                    <SelectTrigger><SelectValue placeholder="Интихоби хона" /></SelectTrigger>
                    <SelectContent>
                      {availableApts.map((a: any) => (
                        <SelectItem key={a.id} value={a.id}>
                          кв. {a.apartment_number} · {a.area} м² ({formatMoney(a.price)})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {selectedApt && (
                <div className="space-y-1.5 pt-1">
                  <Label htmlFor="bSalePricePerM2">Цена продажи за 1 м² (нархи фурӯш барои 1 м²)</Label>
                  <Input
                    id="bSalePricePerM2"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder={basePerM2 > 0 ? String(basePerM2) : "0"}
                    value={salePricePerM2}
                    onChange={(e) => setSalePricePerM2(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    Базовая цена: {basePerM2.toLocaleString()} {activeCurrency}/м² · Площадь: {aptArea} м²
                  </p>
                </div>
              )}

              {selectedApt && (
                <div className="rounded-lg bg-muted/40 p-3 text-xs space-y-1.5 border border-border">
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <span className="text-muted-foreground">Масоҳат:</span>
                      <p className="font-semibold">{aptArea} м²</p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Нархи фурӯш (1 м²):</span>
                      <p className="font-semibold">{formatMoney(perM2 || basePerM2)}/м²</p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Нархи умумии хона:</span>
                      <p className="font-bold text-primary">{formatMoney(price)}</p>
                    </div>
                  </div>
                  {perM2 > 0 && basePerM2 > 0 && perM2 !== basePerM2 && (
                    <div className={`pt-1 border-t border-border flex justify-between ${perM2 < basePerM2 ? "text-destructive" : "text-primary"}`}>
                      <span>Отклонение от базовой цены:</span>
                      <span className="font-semibold">
                        {perM2 > basePerM2 ? "+" : "−"}{Math.abs(Math.round((perM2 - basePerM2) * 100) / 100).toLocaleString()} {activeCurrency}/м² ({(perM2 > basePerM2 ? "+" : "−")}{Math.abs(Math.round((perM2 - basePerM2) * aptArea)).toLocaleString()} {activeCurrency})
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 2. Маълумоти мошин аз рӯи техпаспорт */}
            <div className="space-y-3 rounded-lg border border-border bg-card p-4">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-sm flex items-center gap-2 text-foreground">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/20 text-xs text-primary font-bold">2</span>
                  <Car className="h-4 w-4 text-primary" />
                  Маълумоти воситаи нақлиёт (аз рӯи техпаспорт — ихтиёрӣ)
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="bStateNumber">Рақами қайд (гос. рақам)</Label>
                  <Input
                    id="bStateNumber"
                    placeholder="Масалан: 567AB10"
                    value={stateNumber}
                    onChange={(e) => setStateNumber(e.target.value.toUpperCase())}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bBrandModel">Тамға ва модел</Label>
                  <Input
                    id="bBrandModel"
                    placeholder="Масалан: GAC AION Y PLUS"
                    value={brandModel}
                    onChange={(e) => setBrandModel(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bCarVin">VIN-код</Label>
                  <Input
                    id="bCarVin"
                    placeholder="Масалан: HACAAAB12S1B74106"
                    value={carVin}
                    onChange={(e) => setCarVin(e.target.value.toUpperCase())}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="bCarYear">Соли барориш</Label>
                  <Input
                    id="bCarYear"
                    type="number"
                    placeholder="2025"
                    value={carYear}
                    onChange={(e) => setCarYear(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bCarColor">Ранг</Label>
                  <Input
                    id="bCarColor"
                    placeholder="Сафед (белый)"
                    value={carColor}
                    onChange={(e) => setCarColor(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Навъи кузов</Label>
                  <Select value={carBodyType} onValueChange={setCarBodyType}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Сабукрав (седан)">Сабукрав (седан)</SelectItem>
                      <SelectItem value="Хэтчбек">Хэтчбек</SelectItem>
                      <SelectItem value="Кроссовер">Кроссовер</SelectItem>
                      <SelectItem value="Ҷип (SUV)">Ҷип (SUV)</SelectItem>
                      <SelectItem value="Минивэн">Минивэн</SelectItem>
                      <SelectItem value="Боракаш (грузовой)">Боракаш (грузовой)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Навъи муҳаррик</Label>
                  <Select value={carEngineType} onValueChange={setCarEngineType}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Барқӣ (электро)">Барқӣ (электро)</SelectItem>
                      <SelectItem value="Бензин">Бензин</SelectItem>
                      <SelectItem value="Дизел">Дизел</SelectItem>
                      <SelectItem value="Гибрид">Гибрид</SelectItem>
                      <SelectItem value="Газ">Газ</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="bOwnerName">Соҳиби мошин дар техпаспорт</Label>
                  <Input
                    id="bOwnerName"
                    placeholder="ФҶДММ Эсхата Лизинг"
                    value={carOwnerName}
                    onChange={(e) => setCarOwnerName(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bCarAddress">Суроғаи қайди нақлиёт</Label>
                  <Input
                    id="bCarAddress"
                    placeholder="ш. Душанбе, кӯчаи Абай 58"
                    value={carAddress}
                    onChange={(e) => setCarAddress(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="bRegReason">Асоси бақайдгирӣ</Label>
                  <Input
                    id="bRegReason"
                    placeholder="Шартномаи хариду фурӯш 26-226"
                    value={carRegReason}
                    onChange={(e) => setCarRegReason(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bIssuedBy">Мақомоти додашуда</Label>
                  <Input
                    id="bIssuedBy"
                    placeholder="ШБ ШБДА РВКД ш. Душанбе"
                    value={carIssuedBy}
                    onChange={(e) => setCarIssuedBy(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bIssuedDate">Санаи додашуда</Label>
                  <Input
                    id="bIssuedDate"
                    type="date"
                    value={carIssuedDate}
                    onChange={(e) => setCarIssuedDate(e.target.value)}
                  />
                </div>
              </div>

              {/* Аксҳои мошин ва техпаспорт (ихтиёрӣ, мисли чек) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1">
                  <Label htmlFor="bCarPhoto">Сурати мошин (ихтиёрӣ)</Label>
                  <Input
                    id="bCarPhoto"
                    type="file"
                    accept="image/*"
                    onChange={(e) => setCarPhotoFile(e.target.files?.[0] || null)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bTechDoc">Сурати техпаспорт (ихтиёрӣ)</Label>
                  <Input
                    id="bTechDoc"
                    type="file"
                    accept="image/*,.pdf"
                    onChange={(e) => setTechPassportFile(e.target.files?.[0] || null)}
                  />
                </div>
              </div>
            </div>

            {/* 3. Ҳисоби молиявӣ ва қабули мошин */}
            <div className="space-y-3 rounded-lg border border-primary/30 bg-primary/5 p-4">
              <h3 className="font-semibold text-sm flex items-center gap-2 text-foreground">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/20 text-xs text-primary font-bold">3</span>
                <DollarSign className="h-4 w-4 text-primary" />
                Ҳисоби молиявии бартер
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="bCarValue" className="font-semibold text-foreground">
                    Арзиши қабули мошин (Нархи зачётӣ бо сом.) *
                  </Label>
                  <Input
                    id="bCarValue"
                    type="number"
                    min="0"
                    placeholder="Масалан: 100000"
                    value={carEstimatedValue}
                    onChange={(e) => setCarEstimatedValue(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    Ин маблағ ҳамчун пешпардохти хона (взнос) ба ҳисоб гирифта мешавад.
                  </p>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="bCash">Пардохти иловагии нақдӣ (сом. — ихтиёрӣ)</Label>
                  <Input
                    id="bCash"
                    type="number"
                    min="0"
                    placeholder="0"
                    value={extraCashPaid}
                    onChange={(e) => setExtraCashPaid(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    Агар муштарӣ ба ғайр аз мошин пули нақд ҳам диҳад.
                  </p>
                </div>
              </div>

              {/* Натиҷаи ҳисоб */}
              <div className="rounded-lg border border-border bg-card p-3 space-y-1 text-xs">
                <div className="flex justify-between">
                  <span>Нархи хона:</span>
                  <span className="font-semibold">{formatMoney(price)}</span>
                </div>
                <div className="flex justify-between text-primary">
                  <span>Зачёти мошин:</span>
                  <span className="font-semibold">−{formatMoney(carValue)}</span>
                </div>
                {extraCash > 0 && (
                  <div className="flex justify-between text-success">
                    <span>Пардохти нақдӣ:</span>
                    <span className="font-semibold">−{formatMoney(extraCash)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-border pt-1 font-bold text-sm">
                  <span>Боқимондаи маблағ:</span>
                  <span className={remaining > 0 ? "text-destructive" : "text-success"}>
                    {formatMoney(remaining)}
                  </span>
                </div>
              </div>

              {/* Рассрочка агар боқимонда бошад */}
              {remaining > 0 && (
                <div className="space-y-2 pt-2 border-t border-border">
                  <Label>Нақшаи пардохти бақия ({formatMoney(remaining)})</Label>
                  <div className="flex flex-wrap gap-2">
                    {(["6", "12", "18", "24", "36", "custom"] as const).map((m) => (
                      <Button
                        key={m}
                        type="button"
                        size="sm"
                        variant={plan === m ? "default" : "outline"}
                        onClick={() => setPlan(m)}
                      >
                        {m === "custom" ? "Дигар" : `${m} моҳ`}
                      </Button>
                    ))}
                  </div>

                  {plan === "custom" && (
                    <div className="w-32 pt-1">
                      <Input
                        type="number"
                        min="1"
                        placeholder="Шумораи моҳ"
                        value={customMonths}
                        onChange={(e) => setCustomMonths(e.target.value)}
                      />
                    </div>
                  )}

                  {months > 0 && (
                    <div className="rounded-lg bg-primary/10 p-2.5 text-xs text-primary font-medium flex justify-between">
                      <span>Пардохти моҳона ({months} моҳ):</span>
                      <span className="font-bold">{formatMoney(Math.round(monthly))} / моҳ</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 4. Маълумоти муштарӣ */}
            <div className="space-y-4 rounded-lg border border-border bg-card p-4">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-sm flex items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/20 text-xs text-primary font-bold">4</span>
                  <User className="h-4 w-4 text-primary" />
                  Маълумоти муштарӣ ва шиноснома
                </h3>
              </div>

              {/* Сканери паспорт */}
              <PassportCapture onExtracted={(d, files) => applyPassportParsed(d, files)} />

              {/* Ном, Насаб, Номи падар */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="bFirstName">Ном</Label>
                  <Input
                    id="bFirstName"
                    placeholder="Ном"
                    value={firstName}
                    onChange={(e) => {
                      const v = e.target.value;
                      setFirstName(v);
                      const full = [lastName, v, middleName].filter(Boolean).join(" ");
                      if (full) setFullname(full);
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bLastName">Насаб</Label>
                  <Input
                    id="bLastName"
                    placeholder="Насаб"
                    value={lastName}
                    onChange={(e) => {
                      const v = e.target.value;
                      setLastName(v);
                      const full = [v, firstName, middleName].filter(Boolean).join(" ");
                      if (full) setFullname(full);
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bMiddleName">Номи падар</Label>
                  <Input
                    id="bMiddleName"
                    placeholder="Номи падар"
                    value={middleName}
                    onChange={(e) => {
                      const v = e.target.value;
                      setMiddleName(v);
                      const full = [lastName, firstName, v].filter(Boolean).join(" ");
                      if (full) setFullname(full);
                    }}
                  />
                </div>
              </div>

              {/* Ному насаби пурра */}
              <div className="space-y-1">
                <Label htmlFor="bFullname">Ному насаби пурра *</Label>
                <Input
                  id="bFullname"
                  placeholder="Масалан: Шоймардонзода Раҳматулло Авазхон"
                  value={fullname}
                  onChange={(e) => setFullname(e.target.value)}
                />
              </div>

              {/* Ҷинс, Телефон, Миллат, Санаи таваллуд */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="bGender">Ҷинс</Label>
                  <Select value={gender || "none"} onValueChange={(v) => setGender(v === "none" ? "" : v)}>
                    <SelectTrigger id="bGender"><SelectValue placeholder="Интихоб кунед" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">— Муайян нашудааст —</SelectItem>
                      <SelectItem value="Мард">Мард (M)</SelectItem>
                      <SelectItem value="Зан">Зан (F)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bPhone">Телефон</Label>
                  <Input
                    id="bPhone"
                    placeholder="+992..."
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bNationality">Миллат</Label>
                  <Input
                    id="bNationality"
                    placeholder="Тоҷик"
                    value={nationality}
                    onChange={(e) => setNationality(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bBirthDate">Санаи таваллуд</Label>
                  <Input
                    id="bBirthDate"
                    type="date"
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                  />
                </div>
              </div>

              {/* Серияи паспорт, Рақами паспорт, Personal ID / JIS */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="bSeries">Серияи паспорт</Label>
                  <Input
                    id="bSeries"
                    className="uppercase font-mono"
                    placeholder="A"
                    value={passportSeries}
                    onChange={(e) => setPassportSeries(e.target.value.toUpperCase())}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bPassNumber">Рақами паспорт</Label>
                  <Input
                    id="bPassNumber"
                    className="font-mono"
                    placeholder="1234567"
                    value={passportNumber}
                    onChange={(e) => setPassportNumber(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bPersonalId">Personal ID / JIS</Label>
                  <Input
                    id="bPersonalId"
                    className="font-mono"
                    placeholder="14 рақам"
                    value={personalId}
                    onChange={(e) => setPersonalId(e.target.value.replace(/\D/g, ""))}
                    inputMode="numeric"
                  />
                </div>
              </div>

              {/* Кӣ додаст */}
              <div className="space-y-1">
                <Label htmlFor="bIssuedBy">Кӣ додаст (Мақомоти додашуда)</Label>
                <Input
                  id="bIssuedBy"
                  placeholder="ШВКД-и ноҳияи Сино ш. Душанбе"
                  value={passportIssuedBy}
                  onChange={(e) => setPassportIssuedBy(e.target.value)}
                />
              </div>

              {/* Санаи додан, Санаи анҷоми эътибор */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="bIssuedDate">Санаи додан</Label>
                  <Input
                    id="bIssuedDate"
                    type="date"
                    value={passportIssuedDate}
                    onChange={(e) => setPassportIssuedDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bExpiryDate">Санаи анҷоми эътибор</Label>
                  <Input
                    id="bExpiryDate"
                    type="date"
                    value={passportExpiryDate}
                    onChange={(e) => setPassportExpiryDate(e.target.value)}
                  />
                </div>
              </div>

              {/* Паспорт (матн), ИНН */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="bPassportText">Паспорт (матн)</Label>
                  <Input
                    id="bPassportText"
                    placeholder="Масалан: A 1234567 дода шудааст..."
                    value={passport}
                    onChange={(e) => setPassport(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bInn">ИНН (РМА)</Label>
                  <Input
                    id="bInn"
                    className="font-mono"
                    placeholder="9 рақам"
                    value={inn}
                    onChange={(e) => setInn(e.target.value.replace(/\D/g, "").slice(0, 9))}
                    inputMode="numeric"
                    maxLength={9}
                  />
                </div>
              </div>

              {/* Адрес */}
              <div className="space-y-1">
                <Label htmlFor="bAddress">Адрес (Суроғаи истиқомат)</Label>
                <Input
                  id="bAddress"
                  placeholder="ш. Душанбе, н. Сино, кӯчаи..."
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </div>

              {/* Менеҷер */}
              <div className="space-y-1 pt-1">
                <Label>Менеҷери фурӯш (ихтиёрӣ)</Label>
                <Select value={salesManagerId || "none"} onValueChange={(v) => setSalesManagerId(v === "none" ? "" : v)}>
                  <SelectTrigger><SelectValue placeholder="Интихоб нашудааст" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Бе менеҷер</SelectItem>
                    {salesManagers.map((m: any) => (
                      <SelectItem key={m.id} value={m.id}>{m.fullname} {m.percent ? `(${m.percent}%)` : ""}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="bNotes">Эзоҳи бартер (ихтиёрӣ)</Label>
                <Textarea
                  id="bNotes"
                  rows={2}
                  placeholder="Эзоҳ оид ба ҳолати мошин ва шартҳои созиш..."
                  value={barterNotes}
                  onChange={(e) => setBarterNotes(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Инкор
            </Button>
            <Button
              disabled={addBarterSale.isPending || (!fullname.trim() && !firstName.trim()) || !selectedApt || carValue <= 0}
              onClick={() => addBarterSale.mutate()}
            >
              {addBarterSale.isPending ? "Сабт шуда истодааст..." : "Сабти муомилоти бартерӣ"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
