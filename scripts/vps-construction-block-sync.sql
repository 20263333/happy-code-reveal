CREATE TABLE IF NOT EXISTS public.construction_levels (
 project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
 level integer NOT NULL CHECK (level BETWEEN 0 AND 999),
 label text NOT NULL DEFAULT '' CHECK (length(label)<=100), locked boolean NOT NULL DEFAULT false,
 PRIMARY KEY(project_id,level)
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.construction_levels TO authenticated;
GRANT ALL ON public.construction_levels TO service_role;
ALTER TABLE public.construction_levels ENABLE ROW LEVEL SECURITY;
CREATE TABLE IF NOT EXISTS public.construction_elements (
 project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
 element_key text NOT NULL CHECK (element_key ~ '^\d{1,3}:(\d{1,4}|m\d{1,4}|p|x[a-zA-Z0-9_-]{1,50})$'),
 level integer NOT NULL CHECK (level BETWEEN 0 AND 999),
 kind text NOT NULL CHECK(kind IN ('columns','cores','plate','walls','beams','stairs')),
 label text NOT NULL CHECK(length(label) BETWEEN 1 AND 100), axes text NOT NULL DEFAULT '' CHECK(length(axes)<=100),
 concrete numeric CHECK(concrete>=0 AND concrete<=1000000), rebar numeric CHECK(rebar>=0 AND rebar<=1000000),
 status text CHECK(status IN ('ahead','work','done')), note text NOT NULL DEFAULT '' CHECK(length(note)<=2000),
 updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(project_id,element_key),
 CHECK(split_part(element_key,':',1)::integer=level)
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.construction_elements TO authenticated;
GRANT ALL ON public.construction_elements TO service_role;
ALTER TABLE public.construction_elements ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS construction_elements_level_idx ON public.construction_elements(project_id,level);
CREATE TABLE IF NOT EXISTS public.construction_deliveries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
 level integer CHECK(level BETWEEN 0 AND 999), material text NOT NULL CHECK(material IN ('concrete','rebar')),
 quantity numeric NOT NULL CHECK(quantity>0 AND quantity<=1000000), delivery_date date NOT NULL DEFAULT current_date,
 document text NOT NULL DEFAULT '' CHECK(length(document)<=100), supplier text NOT NULL DEFAULT '' CHECK(length(supplier)<=200),
 note text NOT NULL DEFAULT '' CHECK(length(note)<=2000), created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.construction_deliveries TO authenticated;
GRANT ALL ON public.construction_deliveries TO service_role;
ALTER TABLE public.construction_deliveries ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS construction_deliveries_project_idx ON public.construction_deliveries(project_id,delivery_date DESC,id);
CREATE TABLE IF NOT EXISTS public.construction_rates (
 project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE, level integer NOT NULL CHECK(level BETWEEN 0 AND 999),
 concrete_rate numeric NOT NULL DEFAULT 0 CHECK(concrete_rate>=0 AND concrete_rate<=10000000),
 rebar_rate numeric NOT NULL DEFAULT 0 CHECK(rebar_rate>=0 AND rebar_rate<=10000000),
 labour_rate numeric NOT NULL DEFAULT 0 CHECK(labour_rate>=0 AND labour_rate<=10000000),
 brigade text NOT NULL DEFAULT '' CHECK(length(brigade)<=200), PRIMARY KEY(project_id,level)
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.construction_rates TO authenticated;
GRANT ALL ON public.construction_rates TO service_role;
ALTER TABLE public.construction_rates ENABLE ROW LEVEL SECURITY;
CREATE TABLE IF NOT EXISTS public.construction_payouts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
 level integer NOT NULL CHECK(level BETWEEN 0 AND 999), amount numeric NOT NULL CHECK(amount>0 AND amount<=100000000),
 payment_date date NOT NULL DEFAULT current_date, note text NOT NULL DEFAULT '' CHECK(length(note)<=2000), created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.construction_payouts TO authenticated;
GRANT ALL ON public.construction_payouts TO service_role;
ALTER TABLE public.construction_payouts ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS construction_payouts_project_idx ON public.construction_payouts(project_id,payment_date DESC,id);
CREATE OR REPLACE FUNCTION public.construction_is_owner(p_project uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM public.projects p JOIN public.companies c ON c.id=p.company_id WHERE p.id=p_project AND c.owner_user_id=(select auth.uid())) AND NOT public.is_director((select auth.uid()))
$$;
REVOKE ALL ON FUNCTION public.construction_is_owner(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.construction_is_owner(uuid) TO authenticated,service_role;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['construction_levels','construction_elements','construction_deliveries','construction_rates','construction_payouts'] LOOP
 EXECUTE format('DROP POLICY IF EXISTS construction_read ON public.%I',t);
 EXECUTE format('DROP POLICY IF EXISTS construction_insert ON public.%I',t);
 EXECUTE format('DROP POLICY IF EXISTS construction_update ON public.%I',t);
 EXECUTE format('DROP POLICY IF EXISTS construction_delete ON public.%I',t);
 EXECUTE format('CREATE POLICY construction_read ON public.%I FOR SELECT TO authenticated USING (private.user_can_access_project((select auth.uid()),project_id) OR private.director_can_read_project((select auth.uid()),project_id))',t);
 EXECUTE format('CREATE POLICY construction_insert ON public.%I FOR INSERT TO authenticated WITH CHECK(public.construction_is_owner(project_id))',t);
 EXECUTE format('CREATE POLICY construction_update ON public.%I FOR UPDATE TO authenticated USING(public.construction_is_owner(project_id)) WITH CHECK(public.construction_is_owner(project_id))',t);
 EXECUTE format('CREATE POLICY construction_delete ON public.%I FOR DELETE TO authenticated USING(public.construction_is_owner(project_id))',t);
 END LOOP;
END $$;
DROP POLICY IF EXISTS construction_finance_read ON public.construction_rates;
CREATE POLICY construction_finance_read ON public.construction_rates AS RESTRICTIVE FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()),'owner')) OR (select public.has_role((select auth.uid()),'accountant')) OR (select public.is_director((select auth.uid()))));
DROP POLICY IF EXISTS construction_finance_read ON public.construction_payouts;
CREATE POLICY construction_finance_read ON public.construction_payouts AS RESTRICTIVE FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()),'owner')) OR (select public.has_role((select auth.uid()),'accountant')) OR (select public.is_director((select auth.uid()))));
CREATE OR REPLACE FUNCTION public.construction_guard_level() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE p uuid; l integer; previous_l integer; BEGIN
 p:=CASE WHEN TG_OP='DELETE' THEN OLD.project_id ELSE NEW.project_id END;
 IF TG_OP='UPDATE' AND NEW.project_id IS DISTINCT FROM OLD.project_id THEN RAISE EXCEPTION 'Блокро иваз кардан мумкин нест'; END IF;
 PERFORM id FROM public.projects WHERE id=p FOR UPDATE;
 IF NOT FOUND AND TG_OP='DELETE' THEN RETURN OLD; END IF;
 l:=CASE WHEN TG_OP='DELETE' THEN OLD.level ELSE NEW.level END;
 IF TG_TABLE_NAME='construction_levels' THEN
  IF NOT public.construction_is_owner(p) AND auth.uid() IS NOT NULL THEN RAISE EXCEPTION 'Танҳо соҳиби ширкат'; END IF;
 ELSE
  previous_l:=CASE WHEN TG_OP='UPDATE' THEN OLD.level ELSE l END;
  IF EXISTS(SELECT 1 FROM public.construction_levels WHERE project_id=p AND level IN(l,previous_l) AND locked) THEN RAISE EXCEPTION 'Ошёна барои таҳрир баста аст'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.construction_guard_level() FROM PUBLIC,anon;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['construction_levels','construction_elements','construction_deliveries','construction_rates','construction_payouts'] LOOP
 EXECUTE format('DROP TRIGGER IF EXISTS construction_guard ON public.%I',t);
 EXECUTE format('CREATE TRIGGER construction_guard BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.construction_guard_level()',t);
 END LOOP;
END $$;
CREATE OR REPLACE FUNCTION public.construction_sync_element() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE marks jsonb; BEGIN
 IF TG_OP='UPDATE' AND NEW.element_key IS DISTINCT FROM OLD.element_key THEN RAISE EXCEPTION 'Калиди қисмро иваз кардан мумкин нест'; END IF;
 NEW.updated_at:=now();
 IF NEW.status IS NOT NULL AND NEW.element_key ~ '^\d{1,3}:(\d{1,4}|m\d{1,4}|p)$' THEN
  SELECT coalesce(wall_marks,'{}'::jsonb) INTO marks FROM public.projects WHERE id=NEW.project_id FOR UPDATE;
  IF NEW.status='done' AND NOT marks ? NEW.element_key THEN UPDATE public.projects SET wall_marks=marks || jsonb_build_object(NEW.element_key,current_date::text) WHERE id=NEW.project_id;
  ELSIF NEW.status<>'done' AND marks ? NEW.element_key THEN UPDATE public.projects SET wall_marks=marks-NEW.element_key WHERE id=NEW.project_id;
  END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.construction_sync_element() FROM PUBLIC,anon;
DROP TRIGGER IF EXISTS construction_sync ON public.construction_elements;
CREATE TRIGGER construction_sync BEFORE INSERT OR UPDATE ON public.construction_elements FOR EACH ROW EXECUTE FUNCTION public.construction_sync_element();
CREATE OR REPLACE FUNCTION public.construction_guard_marks() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE k text; BEGIN
 FOR k IN SELECT key FROM (SELECT jsonb_object_keys(coalesce(NEW.wall_marks,'{}'::jsonb)) key UNION SELECT jsonb_object_keys(coalesce(OLD.wall_marks,'{}'::jsonb)) key) keys LOOP
  IF coalesce(NEW.wall_marks,'{}'::jsonb)->k IS DISTINCT FROM coalesce(OLD.wall_marks,'{}'::jsonb)->k AND EXISTS(SELECT 1 FROM public.construction_levels WHERE project_id=NEW.id AND level=split_part(k,':',1)::integer AND locked) THEN RAISE EXCEPTION 'Ошёна барои таҳрир баста аст'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.construction_guard_marks() FROM PUBLIC,anon;
DROP TRIGGER IF EXISTS construction_guard_marks ON public.projects;
CREATE TRIGGER construction_guard_marks BEFORE UPDATE OF wall_marks ON public.projects FOR EACH ROW EXECUTE FUNCTION public.construction_guard_marks();
ALTER TABLE public.construction_photos ADD COLUMN IF NOT EXISTS element_key text;
ALTER TABLE public.construction_photos ADD COLUMN IF NOT EXISTS photo_kind text CHECK(photo_kind IN ('rebar','concrete'));
CREATE INDEX IF NOT EXISTS construction_photos_element_idx ON public.construction_photos(project_id,element_key,taken_at DESC);
NOTIFY pgrst,'reload schema';
CREATE OR REPLACE FUNCTION public.construction_guard_photo() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE p uuid; k text; old_k text; BEGIN
 p:=CASE WHEN TG_OP='DELETE' THEN OLD.project_id ELSE NEW.project_id END;
 k:=CASE WHEN TG_OP='DELETE' THEN OLD.element_key ELSE NEW.element_key END;
 old_k:=CASE WHEN TG_OP='UPDATE' THEN OLD.element_key ELSE k END;
 IF k IS NULL AND old_k IS NULL THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
 IF TG_OP='UPDATE' AND NEW.project_id IS DISTINCT FROM OLD.project_id THEN RAISE EXCEPTION 'Блокро иваз кардан мумкин нест'; END IF;
 IF k IS NOT NULL AND k !~ '^\d{1,3}:(\d{1,4}|m\d{1,4}|p|x[a-zA-Z0-9_-]{1,50})$' THEN RAISE EXCEPTION 'Калиди қисм нодуруст аст'; END IF;
 PERFORM id FROM public.projects WHERE id=p FOR UPDATE;
 IF NOT FOUND AND TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF EXISTS(SELECT 1 FROM public.construction_levels WHERE project_id=p AND level IN(split_part(k,':',1)::integer,split_part(old_k,':',1)::integer) AND locked) THEN RAISE EXCEPTION 'Ошёна барои таҳрир баста аст'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
REVOKE ALL ON FUNCTION public.construction_guard_photo() FROM PUBLIC,anon;
DROP TRIGGER IF EXISTS construction_guard_photo ON public.construction_photos;
CREATE TRIGGER construction_guard_photo BEFORE INSERT OR UPDATE OR DELETE ON public.construction_photos FOR EACH ROW EXECUTE FUNCTION public.construction_guard_photo();
DROP POLICY IF EXISTS construction_photo_project_read ON public.construction_photos;
CREATE POLICY construction_photo_project_read ON public.construction_photos AS RESTRICTIVE FOR SELECT TO authenticated USING(element_key IS NULL OR private.user_can_access_project((select auth.uid()),project_id) OR private.director_can_read_project((select auth.uid()),project_id));
DROP POLICY IF EXISTS construction_photo_owner_insert ON public.construction_photos;
CREATE POLICY construction_photo_owner_insert ON public.construction_photos AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(element_key IS NULL OR public.construction_is_owner(project_id));
DROP POLICY IF EXISTS construction_photo_owner_update ON public.construction_photos;
CREATE POLICY construction_photo_owner_update ON public.construction_photos AS RESTRICTIVE FOR UPDATE TO authenticated USING(element_key IS NULL OR public.construction_is_owner(project_id)) WITH CHECK(element_key IS NULL OR public.construction_is_owner(project_id));
DROP POLICY IF EXISTS construction_photo_owner_delete ON public.construction_photos;
CREATE POLICY construction_photo_owner_delete ON public.construction_photos AS RESTRICTIVE FOR DELETE TO authenticated USING(element_key IS NULL OR public.construction_is_owner(project_id));
NOTIFY pgrst,'reload schema';ALTER TABLE public.construction_deliveries ADD COLUMN IF NOT EXISTS unit_price numeric NOT NULL DEFAULT 0 CHECK(unit_price>=0 AND unit_price<=10000000);
ALTER TABLE public.construction_deliveries ADD COLUMN IF NOT EXISTS post_to_warehouse boolean NOT NULL DEFAULT false;
ALTER TABLE public.construction_deliveries ADD COLUMN IF NOT EXISTS warehouse_receipt_id uuid;
ALTER TABLE public.construction_deliveries ADD COLUMN IF NOT EXISTS warehouse_issue_id uuid;
ALTER TABLE public.construction_payouts ADD COLUMN IF NOT EXISTS post_to_cash boolean NOT NULL DEFAULT false;
ALTER TABLE public.construction_payouts ADD COLUMN IF NOT EXISTS expense_id uuid;
ALTER TABLE public.construction_payouts ADD COLUMN IF NOT EXISTS cash_operation_id uuid;
ALTER TABLE public.project_stages ADD COLUMN IF NOT EXISTS budget numeric CHECK(budget>=0 AND budget<=100000000000);
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS stage_id uuid REFERENCES public.project_stages(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS expenses_stage_idx ON public.expenses(stage_id) WHERE stage_id IS NOT NULL;
CREATE OR REPLACE FUNCTION public.construction_post_delivery() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c uuid; n text; u text; BEGIN
 IF TG_OP IN ('UPDATE','DELETE') THEN
  IF TG_OP='UPDATE' AND NEW.post_to_warehouse=OLD.post_to_warehouse AND NEW.material=OLD.material AND NEW.quantity=OLD.quantity AND NEW.unit_price=OLD.unit_price AND NEW.delivery_date=OLD.delivery_date AND NEW.document=OLD.document AND NEW.supplier=OLD.supplier THEN
   NEW.warehouse_receipt_id:=OLD.warehouse_receipt_id; NEW.warehouse_issue_id:=OLD.warehouse_issue_id; RETURN NEW;
  END IF;
  IF OLD.warehouse_issue_id IS NOT NULL THEN DELETE FROM public.warehouse_issues WHERE id=OLD.warehouse_issue_id; END IF;
  IF OLD.warehouse_receipt_id IS NOT NULL THEN DELETE FROM public.warehouse_receipts WHERE id=OLD.warehouse_receipt_id; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 END IF;
 NEW.warehouse_receipt_id:=NULL; NEW.warehouse_issue_id:=NULL;
 IF NOT NEW.post_to_warehouse THEN RETURN NEW; END IF;
 SELECT company_id INTO c FROM public.projects WHERE id=NEW.project_id;
 IF c IS NULL THEN RAISE EXCEPTION 'Блок ёфт нашуд'; END IF;
 n:=CASE NEW.material WHEN 'concrete' THEN 'Бетон' ELSE 'Арматура' END;
 u:=CASE NEW.material WHEN 'concrete' THEN 'м³' ELSE 'т' END;
 INSERT INTO public.warehouse_receipts(company_id,receipt_date,name,unit,quantity,unit_price,supplier_fio,payment_status,check_number,docs_source,created_by)
  VALUES(c,NEW.delivery_date,n,u,NEW.quantity,NEW.unit_price,nullif(NEW.supplier,''),'cash',nullif(NEW.document,''),'manual',auth.uid()) RETURNING id INTO NEW.warehouse_receipt_id;
 INSERT INTO public.warehouse_issues(company_id,project_id,issue_date,name,unit,quantity,unit_price,created_by)
  VALUES(c,NEW.project_id,NEW.delivery_date,n,u,NEW.quantity,NEW.unit_price,auth.uid()) RETURNING id INTO NEW.warehouse_issue_id;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.construction_post_delivery() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS construction_post ON public.construction_deliveries;
CREATE TRIGGER construction_post BEFORE INSERT OR UPDATE OR DELETE ON public.construction_deliveries FOR EACH ROW EXECUTE FUNCTION public.construction_post_delivery();
CREATE OR REPLACE FUNCTION public.construction_post_payout() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c uuid; r uuid; b text; st uuid; fl uuid; d text; BEGIN
 IF TG_OP IN ('UPDATE','DELETE') THEN
  IF TG_OP='UPDATE' AND NEW.post_to_cash=OLD.post_to_cash AND NEW.amount=OLD.amount AND NEW.payment_date=OLD.payment_date AND NEW.level=OLD.level AND NEW.note=OLD.note THEN
   NEW.expense_id:=OLD.expense_id; NEW.cash_operation_id:=OLD.cash_operation_id; RETURN NEW;
  END IF;
  IF OLD.cash_operation_id IS NOT NULL THEN DELETE FROM public.cash_operations WHERE id=OLD.cash_operation_id; END IF;
  IF OLD.expense_id IS NOT NULL THEN DELETE FROM public.expenses WHERE id=OLD.expense_id; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 END IF;
 NEW.expense_id:=NULL; NEW.cash_operation_id:=NULL;
 IF NOT NEW.post_to_cash THEN RETURN NEW; END IF;
 SELECT company_id INTO c FROM public.projects WHERE id=NEW.project_id;
 IF c IS NULL THEN RAISE EXCEPTION 'Блок ёфт нашуд'; END IF;
 SELECT nullif(brigade,'') INTO b FROM public.construction_rates WHERE project_id=NEW.project_id AND level=NEW.level;
 SELECT id INTO st FROM public.project_stages WHERE project_id=NEW.project_id AND name ~* 'монолит|каркас' ORDER BY sort_order,id LIMIT 1;
 SELECT id INTO fl FROM public.floors WHERE project_id=NEW.project_id AND floor_number=NEW.level+1 ORDER BY id LIMIT 1;
 d:='Музди бригада, ошёнаи '||(NEW.level+1)::text||CASE WHEN NEW.note<>'' THEN ': '||NEW.note ELSE '' END;
 INSERT INTO public.expenses(project_id,amount,category,description,expense_date,created_by,employee_name,floor_id,stage_id)
  VALUES(NEW.project_id,NEW.amount,'masters',d,NEW.payment_date,auth.uid(),b,fl,st) RETURNING id INTO NEW.expense_id;
 r:=public.cash_pick_register(c,NEW.project_id,'TJS');
 IF r IS NOT NULL THEN
  INSERT INTO public.cash_operations(company_id,register_id,shift_id,direction,source,source_id,amount,currency,operation_date,counterparty,note,created_by)
   VALUES(c,r,public.cash_current_shift(r),'out','construction_payout',NEW.id,NEW.amount,'TJS',NEW.payment_date,b,d,auth.uid()) RETURNING id INTO NEW.cash_operation_id;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.construction_post_payout() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS construction_post ON public.construction_payouts;
CREATE TRIGGER construction_post BEFORE INSERT OR UPDATE OR DELETE ON public.construction_payouts FOR EACH ROW EXECUTE FUNCTION public.construction_post_payout();
NOTIFY pgrst,'reload schema';CREATE OR REPLACE FUNCTION public.construction_post_delivery() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c uuid; n text; u text; BEGIN
 IF TG_OP IN ('UPDATE','DELETE') THEN
  IF TG_OP='UPDATE' AND NEW.post_to_warehouse=OLD.post_to_warehouse AND NEW.material=OLD.material AND NEW.quantity=OLD.quantity AND NEW.unit_price=OLD.unit_price AND NEW.delivery_date=OLD.delivery_date AND NEW.document=OLD.document AND NEW.supplier=OLD.supplier THEN
   NEW.warehouse_receipt_id:=OLD.warehouse_receipt_id; NEW.warehouse_issue_id:=OLD.warehouse_issue_id; RETURN NEW;
  END IF;
  -- The receipt goes first: while the issue still exists the stock item is kept, so its removal cannot touch the receipt row being deleted.
  IF OLD.warehouse_receipt_id IS NOT NULL THEN DELETE FROM public.warehouse_receipts WHERE id=OLD.warehouse_receipt_id; END IF;
  IF OLD.warehouse_issue_id IS NOT NULL THEN DELETE FROM public.warehouse_issues WHERE id=OLD.warehouse_issue_id; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 END IF;
 NEW.warehouse_receipt_id:=NULL; NEW.warehouse_issue_id:=NULL;
 IF NOT NEW.post_to_warehouse THEN RETURN NEW; END IF;
 SELECT company_id INTO c FROM public.projects WHERE id=NEW.project_id;
 IF c IS NULL THEN RAISE EXCEPTION 'Блок ёфт нашуд'; END IF;
 n:=CASE NEW.material WHEN 'concrete' THEN 'Бетон' ELSE 'Арматура' END;
 u:=CASE NEW.material WHEN 'concrete' THEN 'м³' ELSE 'т' END;
 INSERT INTO public.warehouse_receipts(company_id,receipt_date,name,unit,quantity,unit_price,supplier_fio,payment_status,check_number,docs_source,created_by)
  VALUES(c,NEW.delivery_date,n,u,NEW.quantity,NEW.unit_price,nullif(NEW.supplier,''),'cash',nullif(NEW.document,''),'manual',auth.uid()) RETURNING id INTO NEW.warehouse_receipt_id;
 INSERT INTO public.warehouse_issues(company_id,project_id,issue_date,name,unit,quantity,unit_price,created_by)
  VALUES(c,NEW.project_id,NEW.delivery_date,n,u,NEW.quantity,NEW.unit_price,auth.uid()) RETURNING id INTO NEW.warehouse_issue_id;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.construction_post_delivery() FROM PUBLIC,anon,authenticated;
-- Removing the only receipt of a stock item failed while the stock was restored before the row was deleted; restore it afterwards.
DO $$ BEGIN
 IF to_regclass('public.warehouse_receipts') IS NOT NULL AND to_regprocedure('public.wh_receipt_reverse()') IS NOT NULL THEN
  DROP TRIGGER IF EXISTS trg_wh_receipt_reverse ON public.warehouse_receipts;
  CREATE TRIGGER trg_wh_receipt_reverse AFTER DELETE ON public.warehouse_receipts FOR EACH ROW EXECUTE FUNCTION public.wh_receipt_reverse();
 END IF;
END $$;
