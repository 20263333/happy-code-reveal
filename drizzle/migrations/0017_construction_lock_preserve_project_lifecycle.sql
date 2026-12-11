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