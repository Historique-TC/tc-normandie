-- =============================================================================
-- TC NORMANDIE — SÉCURISATION RLS SUPABASE (À EXÉCUTER APRÈS SUPABASE AUTH)
-- =============================================================================
-- IMPORTANT :
-- Ne lancez PAS ce script tant que vous n'avez pas :
--   1. Créé vos comptes admin dans Supabase Dashboard → Authentication → Users
--   2. Connecté l'Espace Admin du site à `supabase.auth.signInWithPassword(...)`
-- Sinon, même l'administrateur ne pourra plus enregistrer de modifications
-- depuis l'interface tant qu'il n'aura pas de session Supabase `authenticated`.
-- =============================================================================

-- 1. VEHICLES : lecture publique, écriture réservée aux admins authentifiés
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public select vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Public insert vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Public update vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Public delete vehicles" ON public.vehicles;
CREATE POLICY "Public select vehicles" ON public.vehicles FOR SELECT USING (true);
CREATE POLICY "Admin insert vehicles" ON public.vehicles FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Admin update vehicles" ON public.vehicles FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Admin delete vehicles" ON public.vehicles FOR DELETE TO authenticated USING (true);

-- 2. LINES : lecture publique, écriture réservée aux admins authentifiés
ALTER TABLE public.lines ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public select lines" ON public.lines;
DROP POLICY IF EXISTS "Public insert lines" ON public.lines;
DROP POLICY IF EXISTS "Public update lines" ON public.lines;
DROP POLICY IF EXISTS "Public delete lines" ON public.lines;
CREATE POLICY "Public select lines" ON public.lines FOR SELECT USING (true);
CREATE POLICY "Admin insert lines" ON public.lines FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Admin update lines" ON public.lines FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Admin delete lines" ON public.lines FOR DELETE TO authenticated USING (true);

-- 3. NEWS (y compris config système __lines_display_config__) : lecture publique, écriture admin
ALTER TABLE public.news ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public select news" ON public.news;
DROP POLICY IF EXISTS "Public insert news" ON public.news;
DROP POLICY IF EXISTS "Public update news" ON public.news;
DROP POLICY IF EXISTS "Public delete news" ON public.news;
CREATE POLICY "Public select news" ON public.news FOR SELECT USING (true);
CREATE POLICY "Admin insert news" ON public.news FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Admin update news" ON public.news FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Admin delete news" ON public.news FOR DELETE TO authenticated USING (true);

-- 4. MOVEMENTS : lecture publique, écriture réservée aux admins authentifiés
ALTER TABLE public.movements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public select movements" ON public.movements;
DROP POLICY IF EXISTS "Public insert movements" ON public.movements;
DROP POLICY IF EXISTS "Public update movements" ON public.movements;
DROP POLICY IF EXISTS "Public delete movements" ON public.movements;
CREATE POLICY "Public select movements" ON public.movements FOR SELECT USING (true);
CREATE POLICY "Admin insert movements" ON public.movements FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Admin update movements" ON public.movements FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Admin delete movements" ON public.movements FOR DELETE TO authenticated USING (true);

-- 5. GALLERY : lecture publique, proposition "pending" publique en INSERT uniquement, modération admin
ALTER TABLE public.gallery ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public select gallery" ON public.gallery;
DROP POLICY IF EXISTS "Public insert gallery" ON public.gallery;
DROP POLICY IF EXISTS "Public update gallery" ON public.gallery;
DROP POLICY IF EXISTS "Public delete gallery" ON public.gallery;
CREATE POLICY "Public select gallery" ON public.gallery FOR SELECT USING (true);
CREATE POLICY "Public insert pending proposal" ON public.gallery
  FOR INSERT TO anon
  WITH CHECK (
    id LIKE 'prop-%'
    AND location IS NOT NULL
    AND location LIKE '%"st":"pending"%'
  );
CREATE POLICY "Admin insert gallery" ON public.gallery FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Admin update gallery" ON public.gallery FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Admin delete gallery" ON public.gallery FOR DELETE TO authenticated USING (true);

-- 6. TEAM_CHAT : lecture publique, messages visiteurs en INSERT, modification/suppression admin
ALTER TABLE public.team_chat ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public select team_chat" ON public.team_chat;
DROP POLICY IF EXISTS "Public insert team_chat" ON public.team_chat;
DROP POLICY IF EXISTS "Public update team_chat" ON public.team_chat;
DROP POLICY IF EXISTS "Public delete team_chat" ON public.team_chat;
CREATE POLICY "Public select team_chat" ON public.team_chat FOR SELECT USING (true);
CREATE POLICY "Public insert chat message" ON public.team_chat
  FOR INSERT TO anon
  WITH CHECK (author IS NOT NULL AND author <> 'Système');
CREATE POLICY "Admin all team_chat" ON public.team_chat
  FOR ALL TO authenticated
  USING (true) WITH CHECK (true);
