"use client";

import { motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function ObserverLoginPage() {
  const router = useRouter();
  const reducedMotion = useReducedMotion();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);

    try {
      const supabase = createSupabaseBrowserClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInError) {
        setError("Invalid credentials.");
        setLoading(false);
        return;
      }

      router.replace("/observer/admin");
      router.refresh();
    } catch {
      setError("Root access is unavailable. Please try again.");
      setLoading(false);
    }
  }

  return (
    <main className="observer-root-login">
      <motion.section
        className="observer-root-login-panel"
        initial={reducedMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: reducedMotion ? 0 : 1.5,
          ease: [0.4, 0, 0.2, 1],
        }}
        aria-labelledby="root-access-title"
      >
        <header>
          <span aria-hidden="true">Ø</span>
          <p id="root-access-title">Root Access</p>
        </header>

        <form onSubmit={handleLogin}>
          <label>
            <span>Email</span>
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              disabled={loading}
            />
          </label>

          <label>
            <span>Password</span>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              autoComplete="current-password"
              disabled={loading}
            />
          </label>

          {error ? (
            <p className="observer-root-login-error" role="alert">
              {error}
            </p>
          ) : null}

          <button type="submit" disabled={loading}>
            {loading ? "Entering…" : "Enter"}
          </button>
        </form>

        <Link href="/observer">← Back to the Zero</Link>
      </motion.section>
    </main>
  );
}
