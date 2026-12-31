"use client";
import { useEffect, useState } from "react";
import provinces from "../../data/vietnam-provinces.json";
import type { Coordinates } from "./store-discovery";
export function useStoreLocationState() {
  const [selectedProvince, setSelectedProvince] = useState("");
  const [locationLoaded, setLocationLoaded] = useState(false);
  useEffect(() => {
    // Hydrate browser-only storage after SSR; keep the server and first client render identical.
    /* eslint-disable react-hooks/set-state-in-effect */
    try {
      const saved = localStorage.getItem("stillgood.store-province");
      if (provinces.some(p => p.name === saved)) setSelectedProvince(saved!);
    } catch { /* Storage can be unavailable in private browsing. */ }
    setLocationLoaded(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);
  useEffect(() => {
    if (!locationLoaded) return;
    try { localStorage.setItem("stillgood.store-province", selectedProvince); } catch { /* Keep session selection. */ }
  }, [selectedProvince, locationLoaded]);
  const [locationSource, setLocationSource] = useState("default");
  const [currentLocation, setCurrentLocation] = useState<Coordinates | null>(
    null,
  );
  const [currentLocationLabel, setCurrentLocationLabel] = useState("");
  return {
    selectedProvince,
    setSelectedProvince,
    locationSource,
    setLocationSource,
    currentLocation,
    setCurrentLocation,
    currentLocationLabel,
    setCurrentLocationLabel,
  };
}
