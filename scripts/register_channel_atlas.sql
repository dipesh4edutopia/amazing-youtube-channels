-- Run once in the shared Supabase project's SQL editor, using your admin account.
-- This file is deliberately not executed by the mobile app.
INSERT INTO public.apps (app_key, display_name, is_active)
VALUES ('channel_atlas', 'Channel Atlas', TRUE)
ON CONFLICT (app_key) DO NOTHING;
