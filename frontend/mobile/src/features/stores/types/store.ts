export interface StoreCategory {
  id: number;
  name: string;
  count: number;
}

export interface Store {
  id: number;
  name: string;
  description?: string;
  image?: string;
  address: string;
  latitude?: number;
  longitude?: number;
  productCount: number;
  categories: StoreCategory[];
  hotline?: string;
  hours?: string;
  isLocked?: boolean;
  distance?: number | null;
  joinedAt?: string;
}
