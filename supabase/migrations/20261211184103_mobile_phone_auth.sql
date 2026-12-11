-- =============================================================================
-- SPREAD E-Commerce Platform — Mobile Phone OTP Authentication Support
-- Migration: 20261211184103_mobile_phone_auth.sql
--
-- 1. Adds a partial index on public.profiles(phone) for phone-authenticated users.
-- 2. Updates public.handle_new_user() to normalize Supabase GoTrue's `+`-less
--    auth.users.phone values into canonical E.164 (`+<digits>`) and capture
--    optional `contact_email` metadata while still hardcoding role = 'customer'.
-- 3. Adds AFTER UPDATE trigger on auth.users to keep public.profiles.phone /
--    email in sync when verified auth credentials change.
-- =============================================================================

-- Partial index covering only rows with a phone number
CREATE INDEX IF NOT EXISTS idx_profiles_phone
  ON public.profiles (phone)
  WHERE phone IS NOT NULL;

-- Updated signup provisioning trigger:
-- SECURITY: ALWAYS hardcodes role = 'customer' and NEVER trusts user metadata for role.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_full_name text;
  v_email text;
  v_contact_email text;
  v_phone text;
  v_avatar text;
BEGIN
  v_full_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(trim(NEW.raw_user_meta_data ->> 'name'), ''),
    ''
  );

  v_phone := NULLIF(trim(COALESCE(NEW.phone, NEW.raw_user_meta_data ->> 'phone', '')), '');
  IF v_phone IS NOT NULL AND v_phone ~ '^[0-9]{7,15}$' THEN
    v_phone := '+' || v_phone;
  END IF;

  v_email := NULLIF(lower(trim(COALESCE(NEW.email, ''))), '');
  IF v_email IS NULL THEN
    v_contact_email := NULLIF(lower(trim(COALESCE(NEW.raw_user_meta_data ->> 'contact_email', ''))), '');
    IF v_contact_email IS NOT NULL AND v_contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
      v_email := v_contact_email;
    END IF;
  END IF;

  v_avatar := NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'avatar_url', '')), '');

  INSERT INTO public.profiles (id, full_name, email, phone, avatar_url, role)
  VALUES (
    NEW.id,
    v_full_name,
    COALESCE(v_email, ''),
    v_phone,
    v_avatar,
    'customer'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;

-- Keep public.profiles synchronized if a user verifies a new phone or email in auth.users
CREATE OR REPLACE FUNCTION public.handle_auth_user_updated()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_phone text;
  v_email text;
BEGIN
  IF NEW.phone IS DISTINCT FROM OLD.phone THEN
    v_phone := NULLIF(trim(COALESCE(NEW.phone, '')), '');
    IF v_phone IS NOT NULL AND v_phone ~ '^[0-9]{7,15}$' THEN
      v_phone := '+' || v_phone;
    END IF;

    UPDATE public.profiles
       SET phone = v_phone,
           updated_at = timezone('utc', now())
     WHERE id = NEW.id;
  END IF;

  IF NEW.email IS DISTINCT FROM OLD.email THEN
    v_email := NULLIF(lower(trim(COALESCE(NEW.email, ''))), '');
    IF v_email IS NOT NULL THEN
      UPDATE public.profiles
         SET email = v_email,
             updated_at = timezone('utc', now())
       WHERE id = NEW.id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_auth_user_updated() FROM PUBLIC;

DROP TRIGGER IF EXISTS on_auth_user_updated ON auth.users;
CREATE TRIGGER on_auth_user_updated
  AFTER UPDATE OF phone, email ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_auth_user_updated();

-- Backfill any existing GoTrue phone-authenticated profiles missing the leading '+'
UPDATE public.profiles p
   SET phone = '+' || p.phone,
       updated_at = timezone('utc', now())
  FROM auth.users u
 WHERE u.id = p.id
   AND u.phone IS NOT NULL
   AND p.phone = u.phone
   AND p.phone ~ '^[0-9]{7,15}$';
