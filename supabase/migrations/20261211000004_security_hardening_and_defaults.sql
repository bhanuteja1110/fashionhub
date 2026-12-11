-- =============================================================================
-- SPREAD E-Commerce Platform — Security Hardening & Default Store Settings
-- Migration: 20261211000004_security_hardening_and_defaults.sql
--
-- Fixes SECURITY DEFINER privilege checks to inspect session_user + auth.role()
-- instead of current_user (which always resolves to function owner 'postgres'
-- inside SECURITY DEFINER functions), and guarantees default store_settings row.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.prevent_profile_role_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_jwt_role text;
  v_is_caller_owner boolean := false;
BEGIN
  -- Allow Supabase service_role or direct privileged DB admin connections
  -- (NEVER use current_user inside SECURITY DEFINER — it always resolves to the function owner!)
  v_jwt_role := COALESCE(auth.role(), '');
  IF v_jwt_role = 'service_role'
     OR (
       session_user IN ('postgres', 'supabase_admin', 'supabase_auth_admin')
       AND v_jwt_role NOT IN ('anon', 'authenticated')
     ) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.role IS DISTINCT FROM 'customer' THEN
      IF auth.uid() IS NOT NULL THEN
        SELECT EXISTS (
          SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'owner'
        ) INTO v_is_caller_owner;
      END IF;
      IF NOT v_is_caller_owner THEN
        RAISE EXCEPTION 'Unauthorized: cannot assign elevated role on profile creation'
          USING ERRCODE = '42501';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.role IS DISTINCT FROM OLD.role THEN
    IF auth.uid() IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'owner'
      ) INTO v_is_caller_owner;
    END IF;
    IF NOT v_is_caller_owner THEN
      RAISE EXCEPTION 'Unauthorized: only owners or service role may modify user roles'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public._is_privileged_context()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(auth.role(), '') = 'service_role'
         OR (
           session_user IN ('postgres', 'supabase_admin', 'supabase_auth_admin')
           AND COALESCE(auth.role(), '') NOT IN ('anon', 'authenticated')
         );
$$;

REVOKE ALL ON FUNCTION public._is_privileged_context() FROM PUBLIC;

-- Ensure singleton store_settings exists on fresh installations even without seed.sql
INSERT INTO public.store_settings (singleton_key)
VALUES (true)
ON CONFLICT (singleton_key) DO NOTHING;
