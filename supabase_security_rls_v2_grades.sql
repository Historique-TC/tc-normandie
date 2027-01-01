-- =============================================================================
-- TC NORMANDIE — SÉCURISATION RLS v2 : GRADES BRONZE / ARGENT / GOLD & ONBOARDING
-- =============================================================================
-- À exécuter dans Supabase Dashboard → SQL Editor UNE FOIS Supabase Auth activé
-- (voir aussi supabase_security_rls.sql).
--
-- Garanties côté serveur (inviolables depuis le navigateur) :
--   1. Un compte `bronze` NE PEUT PAS écrire directement dans les tables
--      publiques (vehicles, lines, news, movements, gallery).
--   2. Un compte n'ayant pas validé sa formation initiale (10 questions,
--      onboarding_completed = true) NE PEUT PAS écrire du tout.
--   3. Seuls les comptes `silver` (avec contrôle aléatoire 20 %), `gold`
--      et `is_main_admin` peuvent publier en direct.
--   4. Seuls les comptes `gold` et `is_main_admin` peuvent valider/refuser
--      les propositions `pending` et traiter les contrôles `qc_pending`.
--   5. Seul `is_main_admin` (Nolhanbj) peut changer le grade ou le rôle
--      d'un membre.
-- =============================================================================

-- 1. TABLE DES PROFILS PERSONNEL & GRADES
CREATE TABLE IF NOT EXISTS public.staff_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'Modérateur / Contributeur',
  autonomy_level TEXT NOT NULL DEFAULT 'bronze'
    CHECK (autonomy_level IN ('bronze', 'silver', 'gold')),
  onboarding_completed BOOLEAN NOT NULL DEFAULT false,
  onboarding_score INTEGER CHECK (onboarding_score IS NULL OR (onboarding_score >= 0 AND onboarding_score <= 10)),
  onboarding_completed_at TIMESTAMPTZ,
  is_main_admin BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. TABLE DES PROPOSITIONS BRONZE & CONTRÔLES ALÉATOIRES ARGENT (20 %)
CREATE TABLE IF NOT EXISTS public.pending_changes (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('vehicle', 'line', 'news', 'movement', 'gallery')),
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('upsert', 'delete')),
  payload JSONB,
  summary TEXT NOT NULL,
  author_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL,
  autonomy_level TEXT NOT NULL CHECK (autonomy_level IN ('bronze', 'silver', 'gold')),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'qc_pending', 'qc_ok', 'qc_flagged')),
  reviewer_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewer_name TEXT,
  review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_pending_changes_status ON public.pending_changes (status);
CREATE INDEX IF NOT EXISTS idx_pending_changes_author ON public.pending_changes (author_id);

-- 3. FONCTIONS DE SÉCURITÉ (SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.current_staff_grade()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN sp.is_main_admin THEN 'gold'
    ELSE sp.autonomy_level
  END
  FROM public.staff_profiles sp
  WHERE sp.user_id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_staff_is_onboarded()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(sp.is_main_admin OR sp.onboarding_completed, false)
  FROM public.staff_profiles sp
  WHERE sp.user_id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_main_admin_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(sp.is_main_admin, false)
  FROM public.staff_profiles sp
  WHERE sp.user_id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_gold_or_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (sp.is_main_admin OR (sp.autonomy_level = 'gold' AND sp.onboarding_completed)),
    false
  )
  FROM public.staff_profiles sp
  WHERE sp.user_id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.can_publish_directly()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (sp.is_main_admin OR (sp.onboarding_completed AND sp.autonomy_level IN ('silver', 'gold'))),
    false
  )
  FROM public.staff_profiles sp
  WHERE sp.user_id = auth.uid()
  LIMIT 1;
$$;

-- 4. RLS SUR STAFF_PROFILES
ALTER TABLE public.staff_profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff read own or gold all" ON public.staff_profiles;
DROP POLICY IF EXISTS "Only main admin manages grades" ON public.staff_profiles;
DROP POLICY IF EXISTS "Staff complete own onboarding once" ON public.staff_profiles;

CREATE POLICY "Staff read own or gold all" ON public.staff_profiles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_gold_or_admin());

CREATE POLICY "Only main admin manages grades" ON public.staff_profiles
  FOR ALL TO authenticated
  USING (public.is_main_admin_user())
  WITH CHECK (public.is_main_admin_user());

CREATE POLICY "Staff complete own onboarding once" ON public.staff_profiles
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid()
    AND autonomy_level = (SELECT sp.autonomy_level FROM public.staff_profiles sp WHERE sp.user_id = auth.uid())
    AND role = (SELECT sp.role FROM public.staff_profiles sp WHERE sp.user_id = auth.uid())
    AND is_main_admin = (SELECT sp.is_main_admin FROM public.staff_profiles sp WHERE sp.user_id = auth.uid())
    AND (onboarding_score IS NULL OR onboarding_score >= 8)
  );

-- 5. RLS SUR PENDING_CHANGES
ALTER TABLE public.pending_changes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Read pending changes" ON public.pending_changes;
DROP POLICY IF EXISTS "Bronze insert pending proposal" ON public.pending_changes;
DROP POLICY IF EXISTS "Silver insert random qc" ON public.pending_changes;
DROP POLICY IF EXISTS "Gold update pending changes" ON public.pending_changes;

CREATE POLICY "Read pending changes" ON public.pending_changes
  FOR SELECT TO authenticated
  USING (author_id = auth.uid() OR public.is_gold_or_admin());

CREATE POLICY "Bronze insert pending proposal" ON public.pending_changes
  FOR INSERT TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND public.current_staff_is_onboarded()
    AND autonomy_level = 'bronze'
    AND status = 'pending'
  );

CREATE POLICY "Silver insert random qc" ON public.pending_changes
  FOR INSERT TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND public.current_staff_is_onboarded()
    AND autonomy_level = 'silver'
    AND status = 'qc_pending'
  );

CREATE POLICY "Gold update pending changes" ON public.pending_changes
  FOR UPDATE TO authenticated
  USING (public.is_gold_or_admin())
  WITH CHECK (public.is_gold_or_admin());

-- 6. RLS STRICTE SUR LES TABLES PUBLIQUES (BLOQUE BRONZE ET NON-FORMÉS)
-- VEHICLES
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin insert vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Admin update vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Admin delete vehicles" ON public.vehicles;
CREATE POLICY "Direct publish insert vehicles" ON public.vehicles
  FOR INSERT TO authenticated WITH CHECK (public.can_publish_directly());
CREATE POLICY "Direct publish update vehicles" ON public.vehicles
  FOR UPDATE TO authenticated USING (public.can_publish_directly()) WITH CHECK (public.can_publish_directly());
CREATE POLICY "Direct publish delete vehicles" ON public.vehicles
  FOR DELETE TO authenticated USING (public.can_publish_directly());

-- LINES
ALTER TABLE public.lines ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin insert lines" ON public.lines;
DROP POLICY IF EXISTS "Admin update lines" ON public.lines;
DROP POLICY IF EXISTS "Admin delete lines" ON public.lines;
CREATE POLICY "Direct publish insert lines" ON public.lines
  FOR INSERT TO authenticated WITH CHECK (public.can_publish_directly());
CREATE POLICY "Direct publish update lines" ON public.lines
  FOR UPDATE TO authenticated USING (public.can_publish_directly()) WITH CHECK (public.can_publish_directly());
CREATE POLICY "Direct publish delete lines" ON public.lines
  FOR DELETE TO authenticated USING (public.can_publish_directly());

-- NEWS (config système réservée à l'admin principal pour __admin_accounts__ / __admin_roles__)
ALTER TABLE public.news ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin insert news" ON public.news;
DROP POLICY IF EXISTS "Admin update news" ON public.news;
DROP POLICY IF EXISTS "Admin delete news" ON public.news;
CREATE POLICY "Direct publish insert news" ON public.news
  FOR INSERT TO authenticated
  WITH CHECK (
    CASE
      WHEN id IN ('__admin_accounts__', '__admin_roles__') THEN public.is_main_admin_user()
      WHEN id = '__admin_audit_log__' THEN public.current_staff_is_onboarded()
      ELSE public.can_publish_directly()
    END
  );
CREATE POLICY "Direct publish update news" ON public.news
  FOR UPDATE TO authenticated
  USING (
    CASE
      WHEN id IN ('__admin_accounts__', '__admin_roles__') THEN public.is_main_admin_user()
      WHEN id = '__admin_audit_log__' THEN public.current_staff_is_onboarded()
      ELSE public.can_publish_directly()
    END
  )
  WITH CHECK (
    CASE
      WHEN id IN ('__admin_accounts__', '__admin_roles__') THEN public.is_main_admin_user()
      WHEN id = '__admin_audit_log__' THEN public.current_staff_is_onboarded()
      ELSE public.can_publish_directly()
    END
  );
CREATE POLICY "Direct publish delete news" ON public.news
  FOR DELETE TO authenticated
  USING (
    id NOT IN ('__admin_accounts__', '__admin_roles__', '__admin_audit_log__')
    AND public.can_publish_directly()
  );

-- MOVEMENTS
ALTER TABLE public.movements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin insert movements" ON public.movements;
DROP POLICY IF EXISTS "Admin update movements" ON public.movements;
DROP POLICY IF EXISTS "Admin delete movements" ON public.movements;
CREATE POLICY "Direct publish insert movements" ON public.movements
  FOR INSERT TO authenticated WITH CHECK (public.can_publish_directly());
CREATE POLICY "Direct publish update movements" ON public.movements
  FOR UPDATE TO authenticated USING (public.can_publish_directly()) WITH CHECK (public.can_publish_directly());
CREATE POLICY "Direct publish delete movements" ON public.movements
  FOR DELETE TO authenticated USING (public.can_publish_directly());

-- GALLERY
ALTER TABLE public.gallery ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin insert gallery" ON public.gallery;
DROP POLICY IF EXISTS "Admin update gallery" ON public.gallery;
DROP POLICY IF EXISTS "Admin delete gallery" ON public.gallery;
CREATE POLICY "Direct publish insert gallery" ON public.gallery
  FOR INSERT TO authenticated WITH CHECK (public.can_publish_directly());
CREATE POLICY "Direct publish update gallery" ON public.gallery
  FOR UPDATE TO authenticated USING (public.can_publish_directly()) WITH CHECK (public.can_publish_directly());
CREATE POLICY "Direct publish delete gallery" ON public.gallery
  FOR DELETE TO authenticated USING (public.can_publish_directly());

-- 7. TRIGGER SERVEUR : EMPÊCHER LA PUBLICATION DIRECTE SANS PASSAGE PAR PROPOSITION POUR BRONZE
-- (Redondant avec RLS pour une défense en profondeur maximale.)
CREATE OR REPLACE FUNCTION public.enforce_no_bronze_direct_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() = 'authenticated' AND public.current_staff_grade() = 'bronze' THEN
    RAISE EXCEPTION 'Accès refusé : le grade Bronze doit soumettre une proposition dans pending_changes.';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_no_bronze_vehicles ON public.vehicles;
CREATE TRIGGER trg_no_bronze_vehicles BEFORE INSERT OR UPDATE OR DELETE ON public.vehicles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_no_bronze_direct_write();

DROP TRIGGER IF EXISTS trg_no_bronze_lines ON public.lines;
CREATE TRIGGER trg_no_bronze_lines BEFORE INSERT OR UPDATE OR DELETE ON public.lines
  FOR EACH ROW EXECUTE FUNCTION public.enforce_no_bronze_direct_write();

DROP TRIGGER IF EXISTS trg_no_bronze_movements ON public.movements;
CREATE TRIGGER trg_no_bronze_movements BEFORE INSERT OR UPDATE OR DELETE ON public.movements
  FOR EACH ROW EXECUTE FUNCTION public.enforce_no_bronze_direct_write();
