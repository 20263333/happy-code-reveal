ALTER TABLE public.construction_deliveries ADD COLUMN IF NOT EXISTS unit_price numeric NOT NULL DEFAULT 0 CHECK(unit_price>=0 AND unit_price<=10000000);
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
NOTIFY pgrst,'reload schema';