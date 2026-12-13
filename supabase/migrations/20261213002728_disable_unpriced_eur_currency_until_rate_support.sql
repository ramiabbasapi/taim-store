UPDATE public.supported_currencies SET enabled = false, is_default = false, updated_at = now() WHERE code = 'EUR' AND enabled = true;
