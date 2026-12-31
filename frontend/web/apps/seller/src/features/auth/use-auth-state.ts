"use client";
import { useState } from "react";
import type { Session } from "../../lib/api";
export function useAuthState() {
  const [auth, setAuth] = useState<"login" | "register" | null>(null);
  const [session, updateSession] = useState<Session | null>(null);
  return { auth, setAuth, session, updateSession };
}
