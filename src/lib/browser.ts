"use client";
import { createClient } from "@supabase/supabase-js";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const cloud = !!(url && key);
export const supabase = cloud ? createClient(url!, key!) : null;
let authPromise: Promise<string> | null = null;
export function session(captchaToken?: string) {
  if (!authPromise)
    authPromise = (async () => {
      if (supabase) {
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (data.session) return data.session.access_token;
        const result = await supabase.auth.signInAnonymously({
          options: { captchaToken },
        });
        if (result.error || !result.data.session)
          throw new Error(result.error?.message || "Could not sign in");
        return result.data.session.access_token;
      }
      let id = localStorage.getItem("syncdrop-local-id");
      if (!id) {
        id = crypto.randomUUID();
        localStorage.setItem("syncdrop-local-id", id);
      }
      return id;
    })().catch((e) => {
      authPromise = null;
      throw e;
    });
  return authPromise;
}
export async function api<T>(path: string, method = "GET", body?: unknown) {
  let token = await session();
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    token = data.session?.access_token || token;
  }
  const response = await fetch(path, {
    method,
    headers: {
      Authorization: "Bearer " + token,
      ...(body && !(body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
    },
    body:
      body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data as T;
}
