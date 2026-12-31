"use client";
import { useState } from "react";
import type { Raw } from "../../lib/api";
export function useAccountState() {
  const [addresses, setAddresses] = useState<Raw[]>([]);
  const [deliveryMethods, setDeliveryMethods] = useState<Raw[]>([]);
  const [profile, setProfile] = useState<Raw>({});
  return {
    addresses,
    setAddresses,
    deliveryMethods,
    setDeliveryMethods,
    profile,
    setProfile,
  };
}
