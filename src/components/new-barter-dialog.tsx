import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { ArrowLeftRight, Car, Plus, Upload, CheckCircle2, DollarSign } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SuccessSplash } from "@/components/success-splash";
import { PassportCapture } from "@/components/passport-capture";
import { SaleNumberSelect } from "@/components/sale-number-select";
import { getNextSaleNumber } from "@/lib/sale-number";
import { formatMoney } from "@/lib/constants";
import { NewBadge } from "@/components/new-badge";
import { useAuth } from "@/hooks/use-auth";
import { useT } from "@/lib/i18n";
import { toast } from "sonner";

export function NewBarterButton({
  projectId,
  floors,
  currency,
  onAdded,
}: {
  projectId: string;
  floors: any[];
  currency?: string;
  onAdded: () => void;
}) {
  const { tr } = useT();
  const { user, isOwner, isAccountant, isManager } = useAuth();
  const staffOnly = !isOwner && !isAccountant && !isManager;

  const [open, setOpen] = useState(false);
  const [splash, setSplash] = useState(false);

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
  const [saleNumber, setSaleNumber] = useState("");
  const [salesManagerId, setSalesManagerId] = useState("");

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

  const applyPassportParsed = (parsed: any) => {
    if (parsed.fullname) setFullname(parsed.fullname);
    if (parsed.firstName) setFirstName(parsed.firstName);
    if (parsed.lastName) setLastName(parsed.lastName);
    if (parsed.middleName) setMiddleName(parsed.middleName);
    if (parsed.birthDate) setBirthDate(parsed.birthDate);
    if (parsed.gender) setGender(parsed.gender);
    if (parsed.nationality) setNationality(parsed.nationality);
    if (parsed.passportSeries) setPassportSeries(parsed.passportSeries);
    if (parsed.passportNumber) setPassportNumber(parsed.passportNumber);
    if (parsed.passport) setPassport(parsed.passport);
    if (parsed.personalId) setPersonalId(parsed.personalId);
    if (parsed.issuedBy) setPassportIssuedBy(parsed.issuedBy);
    if (parsed.issuedDate) setPassportIssuedDate(parsed.issuedDate);
    if (parsed.expiryDate) setPassportExpiryDate(parsed.expiryDate);
    if (parsed.inn) setInn(parsed.inn);
    if (parsed.address) setAddress(parsed.address);
  };

  const addBarterSale = useMutation({
    mutationFn: async () => {
      if (!fullname.trim()) throw new Error("Номи пурраи муштарӣ ҳатмист");
      if (!selectedApt) throw new Error("Хонаро интихоб кунед");
      if (carValue <= 0) throw new Error("Арзиши қабули мошинро ворид кунед");

      const { data: proj } = await (supabase as any)
        .from("projects")
        .select("company_id")
        .eq("id", projectId)
        .maybeSingle();
      const companyId = proj?.company_id ?? null;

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

      // 2. Сабти муштарӣ дар customers
      const { data: customer, error: cErr } = await (supabase as any).from("customers").insert({
        company_id: companyId,
        fullname: fullname.trim(),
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
        passport_issued_date: passportIssuedDate || null,
        passport_expiry_date: passportExpiryDate || null,
        inn: inn ? inn.replace(/\D/g, "").slice(0, 9) : null,
      }).select().single();
      if (cErr) throw cErr;

      const saleStatus = remaining <= 0 ? "sold" : "installment";
      let computedDeadline = deadline || null;
      if (!computedDeadline && months > 0) {
        const d = new Date();
        d.setMonth(d.getMonth() + 1);
        computedDeadline = d.toISOString().slice(0, 10);
      }

      const manualNum = saleNumber.trim() ? parseInt(saleNumber.trim(), 10) : null;
      if (saleNumber.trim() && (!manualNum || manualNum < 1)) {
        throw new Error("Рақами шартнома нодуруст");
      }
      let finalSaleNumber: number;
      if (manualNum) {
        let dupQ = (supabase as any).from("sales").select("id").eq("sale_number", manualNum);
        dupQ = companyId ? dupQ.eq("company_id", companyId) : dupQ.eq("project_id", projectId);
        const { data: dup } = await dupQ.maybeSingle();
        if (dup) throw new Error(`Рақами шартнома #${manualNum} аллакай истифода шудааст`);
        finalSaleNumber = manualNum;
      } else {
        finalSaleNumber = await getNextSaleNumber(supabase, { companyId, projectId });
      }

      // 3. Сабти шартнома дар sales
      const { data: sale, error: sErr } = await (supabase as any).from("sales").insert({
        company_id: companyId,
        project_id: projectId,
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
        confirmed_by: payStatus === "confirmed" ? user?.id : null,
        confirmed_at: payStatus === "confirmed" ? new Date().toISOString() : null,
      });
      if (pErr1) console.error("Barter payment error:", pErr1);

      // 5. Агар пули нақди иловагӣ бошад
      if (extraCash > 0) {
        const { error: pErr2 } = await (supabase as any).from("payments").insert({
          sale_id: sale.id,
          amount: extraCash,
          payment_method: "cash",
          note: "Пардохти иловагии нақдӣ (дар муомилоти бартерӣ)",
          created_by: user?.id,
          currency,
          status: payStatus,
          confirmed_by: payStatus === "confirmed" ? user?.id : null,
          confirmed_at: payStatus === "confirmed" ? new Date().toISOString() : null,
        });
        if (pErr2) console.error("Cash payment error:", pErr2);
      }

      // 6. Графики пардохт барои бақия
      if (months > 0 && remaining > 0) {
        const monthlyAmt = Math.floor(remaining / months);
        const nextMonth = (() => { const d = new Date(); d.setMonth(d.getMonth() + 1); return d; })();
        const chosen = deadline ? new Date(deadline) : nextMonth;
        const baseDate = chosen.getTime() < nextMonth.getTime() ? nextMonth : chosen;
        const rows = [];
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
        company_id: companyId,
        project_id: projectId,
        apartment_id: selectedApt.id,
        sale_id: sale.id,
        customer_id: customer.id,
        client_name: fullname.trim(),
        client_phone: phone.trim() || null,
        asset_type: "car",
        asset_name: `${brandModel || 'Авто'} (${stateNumber || 'бе рақам'})`,
        brand_model: brandModel.trim() || null,
        state_number: stateNumber.trim() || null,
        estimated_value: carValue,
        property_value: price,
        cash_paid: extraCash,
        remaining,
        status: "in_stock", // Мошин дар тавозун аст (нафурӯхта)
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
      setFullname(""); setPhone(""); setPassport(""); setAddress("");
      setFirstName(""); setLastName(""); setMiddleName(""); setPersonalId(""); setInn("");
      setBirthDate(""); setPassportSeries(""); setPassportNumber(""); setPassportIssuedBy("");
      setFloorId(""); setApartmentId(""); setSaleNumber(""); setSalesManagerId("");
      setStateNumber(""); setBrandModel(""); setCarVin(""); setCarYear(""); setCarColor("");
      setCarOwnerName(""); setCarAddress(""); setCarRegReason(""); setCarIssuedBy(""); setCarIssuedDate("");
      setCarEstimatedValue(""); setExtraCashPaid(""); setBarterNotes("");
      setCarPhotoFile(null); setTechPassportFile(null);
      onAdded();
    },
    onError: (e: any) => toast.error(e.message || "Хатогӣ ҳангоми сабти бартер"),
  });

  return (
    <>
      <SuccessSplash open={splash} onDone={() => setSplash(false)} title="Муомилоти бартерӣ бо муваффақият сабт шуд!" />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button variant="outline" className="relative border-primary/40 text-primary hover:bg-primary/10">
            <ArrowLeftRight className="mr-2 h-4 w-4" />
            Муомилоти бартерӣ
            <NewBadge since="2026-11-29T14:00:00Z" durationHours={24} />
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
            {/* 1. Интихоби хона */}
            <div className="space-y-3 rounded-lg border border-border bg-card p-4">
              <h3 className="font-semibold text-sm flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/20 text-xs text-primary font-bold">1</span>
                Интихоби ошёна ва хона
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Ошёна *</Label>
                  <Select value={floorId} onValueChange={(v) => { setFloorId(v); setApartmentId(""); }}>
                    <SelectTrigger><SelectValue placeholder="Интихоби ошёна" /></SelectTrigger>
                    <SelectContent>
                      {floors.map((f: any) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.floor_number} ошёна ({f.apartments?.filter((a: any) => a.status === "empty").length} холӣ)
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
                <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/40 p-2.5 text-xs">
                  <div>
                    <span className="text-muted-foreground">Масоҳат:</span>
                    <p className="font-semibold">{aptArea} м²</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Нархи 1 м²:</span>
                    <p className="font-semibold">{formatMoney(perM2 || basePerM2)}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Нархи умумии хона:</span>
                    <p className="font-bold text-primary">{formatMoney(price)}</p>
                  </div>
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
            <div className="space-y-3 rounded-lg border border-border bg-card p-4">
              <h3 className="font-semibold text-sm flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/20 text-xs text-primary font-bold">4</span>
                Маълумоти муштарӣ
              </h3>

              {/* Сканери паспорт */}
              <PassportCapture onParsed={applyPassportParsed} />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="bFullname">Ному насаби пурра *</Label>
                  <Input
                    id="bFullname"
                    placeholder="Масалан: Алиев Валӣ Самиевич"
                    value={fullname}
                    onChange={(e) => setFullname(e.target.value)}
                  />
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
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="bSeries">Силсила ва рақами шиноснома</Label>
                  <div className="flex gap-2">
                    <Input
                      className="w-20 uppercase font-mono"
                      placeholder="A"
                      value={passportSeries}
                      onChange={(e) => setPassportSeries(e.target.value)}
                    />
                    <Input
                      className="flex-1 font-mono"
                      placeholder="1234567"
                      value={passportNumber}
                      onChange={(e) => setPassportNumber(e.target.value)}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bInn">РМА / ИНН</Label>
                  <Input
                    id="bInn"
                    placeholder="9 рақам"
                    value={inn}
                    onChange={(e) => setInn(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bAddress">Суроғаи истиқомат</Label>
                  <Input
                    id="bAddress"
                    placeholder="Суроға..."
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                </div>
              </div>

              {/* Рақами шартнома ва Менеҷер */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1">
                  <Label>Рақами шартнома (ихтиёрӣ)</Label>
                  <SaleNumberSelect
                    projectId={projectId}
                    companyId={companyId}
                    value={saleNumber}
                    onChange={setSaleNumber}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Менеҷери фурӯш</Label>
                  <Select value={salesManagerId} onValueChange={setSalesManagerId}>
                    <SelectTrigger><SelectValue placeholder="Интихоб нашудааст" /></SelectTrigger>
                    <SelectContent>
                      {salesManagers.map((m: any) => (
                        <SelectItem key={m.id} value={m.id}>{m.fullname}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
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
              disabled={addBarterSale.isPending || !fullname.trim() || !selectedApt || carValue <= 0}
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
