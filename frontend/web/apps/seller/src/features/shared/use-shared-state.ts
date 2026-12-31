"use client";
import { useState } from "react";

type ModalType = "address" | "product" | "store" | "lot" | "password" | null;

export function useSharedState(initialModal: ModalType = null) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [modal, setModal] = useState<ModalType>(initialModal);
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
