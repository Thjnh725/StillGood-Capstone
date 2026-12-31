"use client";
import type { Dispatch, SetStateAction } from "react";
import { useEffect } from "react";

type Dependencies = {
  notice: string;
  setNotice: Dispatch<SetStateAction<string>>;
};
export function useNoticeTimeout({ notice, setNotice }: Dependencies) {
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => setNotice(""), 1600);
      return () => clearTimeout(t);
    }
  }, [notice, setNotice]);
}
