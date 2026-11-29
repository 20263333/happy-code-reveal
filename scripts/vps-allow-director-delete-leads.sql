-- Иҷозати нест кардани лидҳо ва муштариёни бидуни шартнома барои Директор ва Роҳбар
-- Сана: 2026-11-29

-- 1. Ҷадвали customers: директорон метавонанд лидҳоро (ки шартнома ё фурӯш надоранд) нест кунанд
DROP POLICY IF EXISTS director_readonly_delete ON public.customers;
CREATE POLICY director_readonly_delete ON public.customers AS RESTRICTIVE FOR DELETE TO authenticated
  USING (
    NOT is_director(auth.uid())
    OR (NOT EXISTS (SELECT 1 FROM public.sales s WHERE s.customer_id = customers.id))
  );

DROP POLICY IF EXISTS "Delete customers (owner)" ON public.customers;
CREATE POLICY "Delete customers (owner)" ON public.customers AS PERMISSIVE FOR DELETE TO authenticated
  USING (
    (company_id = private.user_company_id(auth.uid()))
    AND (
      private.has_role(auth.uid(), 'owner'::app_role)
      OR is_director(auth.uid())
      OR private.is_platform_admin(auth.uid())
    )
  );

-- 2. Ҷадвали customer_interactions: роҳбар ва директор метавонанд нест кунанд
DROP POLICY IF EXISTS director_readonly_delete ON public.customer_interactions;

DROP POLICY IF EXISTS customer_interactions_delete ON public.customer_interactions;
CREATE POLICY customer_interactions_delete ON public.customer_interactions AS PERMISSIVE FOR DELETE TO authenticated
  USING (
    company_id = private.user_company_id(auth.uid())
    AND (
      private.has_role(auth.uid(), 'owner'::app_role)
      OR is_director(auth.uid())
      OR private.is_platform_admin(auth.uid())
    )
  );

-- 3. Ҷадвалҳои whatsapp_chats ва whatsapp_messages: иҷозати комили DELETE
DROP POLICY IF EXISTS wa_chats_company_delete ON public.whatsapp_chats;
CREATE POLICY wa_chats_company_delete ON public.whatsapp_chats AS PERMISSIVE FOR DELETE TO authenticated
  USING (
    company_id = user_company_id(auth.uid())
    OR company_id = private.user_company_id(auth.uid())
  );

DROP POLICY IF EXISTS wa_messages_company_delete ON public.whatsapp_messages;
CREATE POLICY wa_messages_company_delete ON public.whatsapp_messages AS PERMISSIVE FOR DELETE TO authenticated
  USING (
    company_id = user_company_id(auth.uid())
    OR company_id = private.user_company_id(auth.uid())
  );
