CREATE TABLE IF NOT EXISTS public.wappi_webhook_events (
  delivery_id text PRIMARY KEY,
  payload jsonb NOT NULL,
  normalized_event jsonb NOT NULL,
  company_id uuid,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  retry_at timestamptz NOT NULL DEFAULT now(),
  processing_error text
);
GRANT ALL ON public.wappi_webhook_events TO service_role;
ALTER TABLE public.wappi_webhook_events ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS wappi_events_pending ON public.wappi_webhook_events(retry_at) WHERE processed_at IS NULL;

-- Ҷадвалҳои CRM ва WhatsApp
CREATE TABLE IF NOT EXISTS public.sales_team_members (
  id uuid DEFAULT gen_random_uuid(),
  company_id uuid,
  owner_user_id uuid,
  user_id uuid,
  email text,
  fullname text,
  kind text DEFAULT 'manager'::text,
  percent numeric DEFAULT 0,
  is_active boolean DEFAULT true,
  phone text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.whatsapp_accounts (
  id uuid DEFAULT gen_random_uuid(),
  company_id uuid,
  profile_id text,
  label text,
  phone text,
  enabled boolean DEFAULT true,
  api_token text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.whatsapp_chats (
  id uuid DEFAULT gen_random_uuid(),
  company_id uuid,
  profile_id text,
  chat_id text,
  phone text,
  display_name text,
  customer_id uuid,
  last_message_text text,
  last_message_at timestamp with time zone,
  last_direction text,
  unread_count integer DEFAULT 0,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  avatar_url text
);

CREATE TABLE IF NOT EXISTS public.whatsapp_messages (
  id uuid DEFAULT gen_random_uuid(),
  company_id uuid,
  chat_id uuid,
  customer_id uuid,
  direction text,
  body text,
  message_type text DEFAULT 'text'::text,
  media_url text,
  media_meta jsonb,
  wappi_message_id text,
  status text DEFAULT 'pending'::text,
  sent_at timestamp with time zone DEFAULT now(),
  error_text text,
  raw jsonb,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

-- Сутунҳои иловагӣ
ALTER TABLE public.whatsapp_accounts ADD COLUMN IF NOT EXISTS api_token text;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS avatar_url text;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS assigned_manager_id uuid;
ALTER TABLE public.sales_team_members ADD COLUMN IF NOT EXISTS phone text;

-- Primary Keys барои ҷадвалҳо
DO $$ BEGIN ALTER TABLE public.whatsapp_chats ADD CONSTRAINT whatsapp_chats_pkey PRIMARY KEY (id); EXCEPTION WHEN duplicate_object THEN NULL; WHEN others THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE public.whatsapp_messages ADD CONSTRAINT whatsapp_messages_pkey PRIMARY KEY (id); EXCEPTION WHEN duplicate_object THEN NULL; WHEN others THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE public.sales_team_members ADD CONSTRAINT sales_team_members_pkey PRIMARY KEY (id); EXCEPTION WHEN duplicate_object THEN NULL; WHEN others THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE public.whatsapp_accounts ADD CONSTRAINT whatsapp_accounts_pkey PRIMARY KEY (id); EXCEPTION WHEN duplicate_object THEN NULL; WHEN others THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE public.customers ADD CONSTRAINT customers_pkey PRIMARY KEY (id); EXCEPTION WHEN duplicate_object THEN NULL; WHEN others THEN NULL; END $$;

-- REPLICA IDENTITY FULL барои Realtime то хатои 55000 ҳангоми UPDATE рух надиҳад
ALTER TABLE public.whatsapp_chats REPLICA IDENTITY FULL;
ALTER TABLE public.whatsapp_messages REPLICA IDENTITY FULL;
ALTER TABLE public.sales_team_members REPLICA IDENTITY FULL;
ALTER TABLE public.customers REPLICA IDENTITY FULL;

CREATE OR REPLACE FUNCTION public.process_wappi_event(_delivery_id text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  inbox public.wappi_webhook_events%ROWTYPE;
  e jsonb;
  tenant uuid;
  profile text;
  customer uuid;
  chat uuid;
  msg uuid;
  moment timestamptz;
  result text:='message_saved';
  old_status text;
  raw_phone text;
  clean_digits text;
  raw_chat_id text;
  next_manager_id uuid;
BEGIN
 SELECT * INTO inbox FROM public.wappi_webhook_events WHERE delivery_id=_delivery_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'missing_receipt'; END IF;
 IF inbox.processed_at IS NOT NULL THEN RETURN jsonb_build_object('ok',true,'result','duplicate_skipped'); END IF;

 e:=inbox.normalized_event;

 -- Агар рӯйдод умуман incoming ё outgoing ё status набошад (масалан pings/unknown), сабт карда мегузарем
 IF e->>'kind' NOT IN ('incoming', 'outgoing', 'status') THEN
  UPDATE public.wappi_webhook_events SET processed_at=now(), processing_error=NULL WHERE delivery_id=_delivery_id;
  RETURN jsonb_build_object('ok',true,'result','ignored');
 END IF;

 profile:=nullif(trim(e->>'profileId'),'');

 -- 1) Муайян кардани ширкат (tenant) аз рӯи profile_id
 IF profile IS NOT NULL THEN
  SELECT company_id INTO tenant FROM public.whatsapp_accounts
  WHERE (lower(trim(profile_id))=lower(profile) OR profile_id=profile) AND enabled IS TRUE
  ORDER BY id LIMIT 1;
 END IF;

 -- Агар танҳо як аккаунти фаъол бошад ва profile ёфт нашуда бошад, онро истифода мебарем
 IF tenant IS NULL THEN
  IF (SELECT count(DISTINCT company_id) FROM public.whatsapp_accounts WHERE enabled IS TRUE)=1 THEN
   SELECT company_id, profile_id INTO tenant, profile FROM public.whatsapp_accounts WHERE enabled IS TRUE ORDER BY id LIMIT 1;
  END IF;
 END IF;

 IF tenant IS NULL THEN
  UPDATE public.wappi_webhook_events SET processing_error='unmapped_profile',retry_at=now()+interval '1 minute' WHERE delivery_id=_delivery_id;
  RETURN jsonb_build_object('ok',false,'result','unmapped_profile');
 END IF;

 UPDATE public.wappi_webhook_events SET company_id=tenant WHERE delivery_id=_delivery_id;
 PERFORM pg_advisory_xact_lock(hashtextextended(tenant::text,0));
 moment:=(e->>'sentAt')::timestamptz;

 IF e->>'kind'='status' THEN
  SELECT id,status INTO msg,old_status FROM public.whatsapp_messages WHERE company_id=tenant AND wappi_message_id=e->>'messageId' ORDER BY created_at LIMIT 1;
  IF msg IS NULL THEN
   UPDATE public.wappi_webhook_events SET processing_error='status_pending',retry_at=now()+interval '1 minute' WHERE delivery_id=_delivery_id;
   RETURN jsonb_build_object('ok',true,'result','status_pending');
  END IF;
  IF e->>'status' IN ('sent','delivered','read','failed') AND (CASE old_status WHEN 'read' THEN 3 WHEN 'delivered' THEN 2 WHEN 'sent' THEN 1 ELSE 0 END)<=(CASE e->>'status' WHEN 'read' THEN 3 WHEN 'delivered' THEN 2 WHEN 'sent' THEN 1 ELSE 0 END) THEN
   UPDATE public.whatsapp_messages SET status=e->>'status' WHERE id=msg AND company_id=tenant;
  END IF;
  result:='status_updated';

 ELSIF e->>'kind' NOT IN ('incoming','outgoing') THEN
  result:='ignored';

 ELSE
  raw_phone := nullif(trim(e->>'phone'),'');
  raw_chat_id := nullif(trim(e->>'chatId'),'');
  clean_digits := regexp_replace(coalesce(raw_phone, raw_chat_id, ''), '[^0-9]', '', 'g');

  IF raw_phone IS NULL AND raw_chat_id IS NULL AND length(clean_digits) = 0 THEN
   result:='ignored';
  ELSE
   SELECT id INTO msg FROM public.whatsapp_messages WHERE company_id=tenant AND wappi_message_id=e->>'messageId' ORDER BY created_at LIMIT 1;
   IF msg IS NOT NULL THEN
    result:='duplicate_skipped';
   ELSE
    -- Ҷустуҷӯи муштарӣ аз рӯи 7 рақами охири телефон
    IF length(clean_digits) >= 7 THEN
     SELECT id INTO customer FROM public.customers
     WHERE company_id=tenant AND right(regexp_replace(coalesce(phone,''),'[^0-9]','','g'),7)=right(clean_digits,7)
     ORDER BY created_at,id LIMIT 1;
    END IF;

    -- Агар муштарӣ ёфт нашавад ва паём воридотӣ бошад, ба CRM Воронка фурӯш ҳамчун "Лиди нав" илова мекунем
    IF customer IS NULL AND e->>'kind'='incoming' THEN
     -- Тақсимоти баробар (Round-Robin): менеҷери фаъол бо камтарин лидҳои фаъол
     SELECT id INTO next_manager_id
     FROM public.sales_team_members
     WHERE company_id = tenant AND is_active IS TRUE AND (kind = 'manager' OR kind IS NULL)
     ORDER BY (
       SELECT count(*) FROM public.customers c
       WHERE c.company_id = tenant AND c.assigned_manager_id = sales_team_members.id AND c.status NOT IN ('closed', 'cancelled')
     ) ASC, created_at ASC
     LIMIT 1;

     INSERT INTO public.customers(company_id,fullname,phone,status,funnel_stage,source,assigned_manager_id,avatar_url)
     VALUES(
      tenant,
      coalesce(nullif(trim(e->>'senderName'),''), 'WhatsApp ' || coalesce('+' || nullif(clean_digits,''), raw_chat_id, 'Номаълум')),
      coalesce('+' || nullif(clean_digits,''), raw_chat_id, '+992000000000'),
      'new',
      'lead',
      'whatsapp',
      next_manager_id,
      nullif(trim(e->>'avatarUrl'),'')
     ) RETURNING id INTO customer;
    ELSIF customer IS NOT NULL AND nullif(trim(e->>'avatarUrl'),'') IS NOT NULL THEN
     UPDATE public.customers
     SET avatar_url = coalesce(avatar_url, nullif(trim(e->>'avatarUrl'),''))
     WHERE id = customer;
    END IF;

    -- Чат дар whatsapp_chats
    SELECT id INTO chat FROM public.whatsapp_chats
    WHERE company_id=tenant AND chat_id=coalesce(raw_chat_id, (clean_digits)||'@c.us')
    ORDER BY created_at,id LIMIT 1;

    IF chat IS NULL THEN
     INSERT INTO public.whatsapp_chats(company_id,profile_id,chat_id,phone,display_name,customer_id,avatar_url)
     VALUES(
      tenant,
      coalesce(profile, e->>'profileId'),
      coalesce(raw_chat_id, (clean_digits)||'@c.us'),
      coalesce(raw_phone, clean_digits, raw_chat_id),
      nullif(trim(e->>'senderName'),''),
      customer,
      nullif(trim(e->>'avatarUrl'),'')
     ) RETURNING id INTO chat;
    ELSE
     UPDATE public.whatsapp_chats
     SET customer_id=coalesce(customer_id, customer),
         display_name=coalesce(nullif(trim(e->>'senderName'),''), display_name),
         avatar_url=coalesce(nullif(trim(e->>'avatarUrl'),''), avatar_url)
     WHERE id=chat AND company_id=tenant;
    END IF;

    IF e->>'kind'='outgoing' AND nullif(e->>'messageId','') IS NOT NULL THEN
     SELECT id INTO msg FROM public.whatsapp_messages
     WHERE company_id=tenant AND chat_id=chat AND direction='outgoing' AND wappi_message_id IS NULL AND status='pending' AND body=coalesce(e->>'text','')
     ORDER BY created_at DESC LIMIT 1;
    END IF;

    IF msg IS NOT NULL THEN
     UPDATE public.whatsapp_messages SET wappi_message_id=e->>'messageId',status=coalesce(e->>'status','sent') WHERE id=msg AND company_id=tenant;
    ELSE
     INSERT INTO public.whatsapp_messages(company_id,chat_id,customer_id,direction,body,message_type,media_url,media_meta,wappi_message_id,status,sent_at,raw)
     VALUES(tenant,chat,customer,e->>'kind',e->>'text',e->>'messageType',e->>'mediaUrl',nullif(e->'mediaMeta','null'::jsonb),e->>'messageId',CASE WHEN e->>'kind'='incoming' THEN 'delivered' ELSE coalesce(e->>'status','sent') END,moment,inbox.payload);
    END IF;

    UPDATE public.whatsapp_chats
    SET last_message_text=CASE WHEN last_message_at IS NULL OR last_message_at<=moment THEN coalesce(e->>'text',CASE WHEN e->>'mediaUrl' IS NOT NULL THEN 'Файл' END) ELSE last_message_text END,
        last_direction=CASE WHEN last_message_at IS NULL OR last_message_at<=moment THEN e->>'kind' ELSE last_direction END,
        unread_count=CASE WHEN e->>'kind'='incoming' THEN coalesce(unread_count,0)+1 WHEN last_message_at IS NULL OR last_message_at<=moment THEN 0 ELSE unread_count END,
        last_message_at=greatest(last_message_at,moment)
    WHERE id=chat AND company_id=tenant;
   END IF;
  END IF;
 END IF;

 UPDATE public.wappi_webhook_events SET processed_at=now(),processing_error=NULL WHERE delivery_id=_delivery_id;
 INSERT INTO public.whatsapp_webhook_logs(company_id,event,level,message) VALUES(tenant,e->>'kind','info',result);
 RETURN jsonb_build_object('ok',true,'result',result);
EXCEPTION WHEN OTHERS THEN
 UPDATE public.wappi_webhook_events SET processing_error=SQLSTATE || ': ' || SQLERRM,retry_at=now()+interval '1 minute' WHERE delivery_id=_delivery_id;
 RETURN jsonb_build_object('ok',false,'result','processing_failed','code',SQLSTATE,'error',SQLERRM);
END;
$$;

-- Функсияи тақсимоти баробари лидҳои бесоҳиб (Round-Robin)
CREATE OR REPLACE FUNCTION public.distribute_unassigned_leads(_company_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  c_row record;
  mgr_id uuid;
  cnt integer := 0;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.sales_team_members
    WHERE company_id = _company_id AND is_active IS TRUE AND (kind = 'manager' OR kind IS NULL)
  ) THEN
    RETURN 0;
  END IF;

  FOR c_row IN
    SELECT id FROM public.customers
    WHERE company_id = _company_id AND assigned_manager_id IS NULL
    ORDER BY created_at ASC
  LOOP
    SELECT id INTO mgr_id
    FROM public.sales_team_members
    WHERE company_id = _company_id AND is_active IS TRUE AND (kind = 'manager' OR kind IS NULL)
    ORDER BY (
      SELECT count(*) FROM public.customers c
      WHERE c.company_id = _company_id AND c.assigned_manager_id = sales_team_members.id AND c.status NOT IN ('closed', 'cancelled')
    ) ASC, created_at ASC
    LIMIT 1;

    IF mgr_id IS NOT NULL THEN
      UPDATE public.customers SET assigned_manager_id = mgr_id WHERE id = c_row.id;
      cnt := cnt + 1;
    END IF;
  END LOOP;

  RETURN cnt;
END;
$$;

CREATE OR REPLACE FUNCTION public.receive_wappi_event(_delivery_id text,_payload jsonb,_event jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF length(_delivery_id)<>64 OR jsonb_typeof(_payload)<>'object' OR jsonb_typeof(_event)<>'object' THEN RAISE EXCEPTION 'invalid_event'; END IF;
 INSERT INTO public.wappi_webhook_events(delivery_id,payload,normalized_event) VALUES(_delivery_id,_payload,_event) ON CONFLICT(delivery_id) DO NOTHING;
 RETURN public.process_wappi_event(_delivery_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.recover_wappi_events(_limit integer DEFAULT 10) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE row record; recovered integer:=0; outcome jsonb;
BEGIN
 FOR row IN SELECT delivery_id FROM public.wappi_webhook_events WHERE processed_at IS NULL ORDER BY received_at ASC LIMIT least(greatest(_limit,1),100) FOR UPDATE SKIP LOCKED LOOP
  outcome:=public.process_wappi_event(row.delivery_id);
  IF outcome->>'ok'='true' AND outcome->>'result'<>'status_pending' THEN recovered:=recovered+1; END IF;
 END LOOP;
 RETURN recovered;
END;
$$;

-- Фаъолсозии Supabase Realtime барои огоҳиномаҳои фаврӣ
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.customers;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.whatsapp_messages;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.whatsapp_chats;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.sales_team_members;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.process_wappi_event(text),public.receive_wappi_event(text,jsonb,jsonb),public.recover_wappi_events(integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.process_wappi_event(text),public.receive_wappi_event(text,jsonb,jsonb),public.recover_wappi_events(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.distribute_unassigned_leads(uuid) TO authenticated, service_role;

NOTIFY pgrst,'reload schema';
