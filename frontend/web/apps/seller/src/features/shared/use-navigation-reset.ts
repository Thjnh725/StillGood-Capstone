"use client";
import type { Dispatch, SetStateAction } from "react";
import { useEffect } from "react";

type Dependencies = {
  setMobileMenu: Dispatch<SetStateAction<boolean>>;
  setError: Dispatch<SetStateAction<string>>;
  path: string;
};
export function useNavigationReset({
  setMobileMenu,
  setError,
  path,
}: Dependencies) {
  useEffect(() => {
    setMobileMenu(false);
    setError("");
  }, [path, setError, setMobileMenu]);
}
