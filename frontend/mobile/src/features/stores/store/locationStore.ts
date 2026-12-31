import { create } from 'zustand';

import type { LocationOrigin } from '../components/BuyerLocationPanel';

interface LocationState {
  origin: LocationOrigin | null;
  setOrigin: (origin: LocationOrigin | null) => void;
}

export const useLocationStore = create<LocationState>((set) => ({
  origin: null,
  setOrigin: (origin) => set({ origin }),
}));

