import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Validates the current Supabase identity with the Auth server.
 *
 * `getSession()` reads the cookie without revalidating its embedded user, so it
 * is not sufficient for protecting privileged server-rendered data.
 */
export const requireAuth = cache(async () => {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    redirect("/observer/login");
  }

  return user;
});
