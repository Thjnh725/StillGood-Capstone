"use client";
import { useState } from "react";
export function useSharedState() {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [modal, setModal] = useState<
    "address" | "product" | "store" | "lot" | "password" | null
  >(null);
  return {
    loading,
    setLoading,
    busy,
    setBusy,
    error,
    setError,
    fieldErrors,
    setFieldErrors,
    notice,
    setNotice,
    mobileMenu,
    setMobileMenu,
    modal,
    setModal,
  };
}
