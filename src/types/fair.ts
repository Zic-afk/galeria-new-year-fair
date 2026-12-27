export interface Shop {
  id: number;
  slug: string;
  name: string;
  category: string;
  shortDescription: string;
  description: string;
  images: string[];
  products: Product[];
  services: string[];
  contacts?: Contact[];
  keywords: string[];
  published: boolean;
}

export interface Product {
  name: string;
  description?: string;
  price?: number;
  image?: string;
  keywords?: string[];
}

export interface Contact {
  type: 'phone' | 'telegram' | 'website';
  value: string;
}

export interface MapPoint {
  id: number;
  x: number;
  y: number;
}
export interface Category {
  id: string;
  name: string;
}
export interface Photo {
  path: string;
  alt: string;
}
export interface Fair {
  name: string;
  description: string;
  venue: string;
  city: string;
  address: string;
  metro: string;
  latitude: number;
  longitude: number;
  dates: string | null;
  hours: string | null;
  floor: string | null;
}
