"use client";
import { useState } from "react";
import type { Session } from "../../lib/api";
export function useAuthState() {
  const [auth, setAuth] = useState<"login" | "register" | null>(null);
  // Where to send the buyer back to once /dang-nhap finishes (the page they were on).
  const [authReturnTo, setAuthReturnTo] = useState<string | null>(null);
  const [session, updateSession] = useState<Session | null>(null);
  return { auth, setAuth, authReturnTo, setAuthReturnTo, session, updateSession };
}
