CREATE OR REPLACE FUNCTION public.construction_guard_photo() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE p uuid; k text; old_k text; BEGIN
 p:=CASE WHEN TG_OP='DELETE' THEN OLD.project_id ELSE NEW.project_id END;
 k:=CASE WHEN TG_OP='DELETE' THEN OLD.element_key ELSE NEW.element_key END;
 old_k:=CASE WHEN TG_OP='UPDATE' THEN OLD.element_key ELSE k END;
 IF k IS NULL AND old_k IS NULL THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
 IF TG_OP='UPDATE' AND NEW.project_id IS DISTINCT FROM OLD.project_id THEN RAISE EXCEPTION 'Блокро иваз кардан мумкин нест'; END IF;
 IF k IS NOT NULL AND k !~ '^\d{1,3}:(\d{1,4}|m\d{1,4}|p|x[a-zA-Z0-9_-]{1,50})$' THEN RAISE EXCEPTION 'Калиди қисм нодуруст аст'; END IF;
 PERFORM id FROM public.projects WHERE id=p FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.construction_levels WHERE project_id=p AND level IN(split_part(k,':',1)::integer,split_part(old_k,':',1)::integer) AND locked) THEN RAISE EXCEPTION 'Ошёна барои таҳрир баста аст'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
REVOKE ALL ON FUNCTION public.construction_guard_photo() FROM PUBLIC,anon;
CREATE TRIGGER construction_guard_photo BEFORE INSERT OR UPDATE OR DELETE ON public.construction_photos FOR EACH ROW EXECUTE FUNCTION public.construction_guard_photo();
CREATE POLICY construction_photo_project_read ON public.construction_photos AS RESTRICTIVE FOR SELECT TO authenticated USING(element_key IS NULL OR private.user_can_access_project((select auth.uid()),project_id) OR private.director_can_read_project((select auth.uid()),project_id));
CREATE POLICY construction_photo_owner_insert ON public.construction_photos AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(element_key IS NULL OR public.construction_is_owner(project_id));
CREATE POLICY construction_photo_owner_update ON public.construction_photos AS RESTRICTIVE FOR UPDATE TO authenticated USING(element_key IS NULL OR public.construction_is_owner(project_id)) WITH CHECK(element_key IS NULL OR public.construction_is_owner(project_id));
CREATE POLICY construction_photo_owner_delete ON public.construction_photos AS RESTRICTIVE FOR DELETE TO authenticated USING(element_key IS NULL OR public.construction_is_owner(project_id));
NOTIFY pgrst,'reload schema';