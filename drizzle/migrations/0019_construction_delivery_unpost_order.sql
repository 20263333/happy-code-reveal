CREATE OR REPLACE FUNCTION public.construction_post_delivery() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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