import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

export type Person = {
  id: string;
  name: string;
  tags: string[];
  find_me?: string | null;
  created_at: string;
};
