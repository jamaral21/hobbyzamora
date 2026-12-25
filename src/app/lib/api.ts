// API Client for HobbyZamora
// Replaces mock data with real API calls

import { clearCustomerToken, getAdminToken, getCustomerToken, setCustomerToken } from './authStorage';

const API_BASE = '/api';

// Types matching the database schema
export interface Product {
  id: string;
  sku: string;
  ean?: number | null;
  name: string;
  category: string;
  price: number;
  discountPercent?: number;
  cost: number;
  floorPrice?: number;
  stock: number;
  initialStock: number;
  images: string[];
  description: string | null;
  status: 'ACTIVE' | 'DRAFT' | 'ARCHIVED' | 'HIDDEN';
  featured?: boolean;
  isPresale?: boolean;
  presaleMaxQty?: number;
  presaleAvailQty?: number;
  presaleEndDate?: string;
  presalePublishAt?: string | null;
  presalePaymentHours?: number;
  presaleArrivedAt?: string | null;
  variants?: ProductVariant[];
}

export interface ProductSectionChild {
  id: string;
  name: string;
  slug: string;
}

export interface ProductSectionGroup {
  parentCategory: string;
  slug: string;
  children: ProductSectionChild[];
}

export interface ProductVariant {
  id: string;
  name: string;
  options: string[];
  qualityCode?: string | null;
  imageUrl?: string | null;
  stock: number;
  price?: number | null;
  floorPrice?: number;
  marketPrice?: number | null;
  marketPriceClp?: number | null;
  marketCurrency?: string | null;
  marketUpdatedAt?: string | null;
  priceChartingId?: string | null;
  condition?: 'SEALED' | 'OPENED' | null;
  paymentType?: 'CASH' | 'CARD' | null;
}

export interface PresaleVariantPrices {
  sealedCash: number;
  sealedCard: number;
  openedCash: number;
  openedCard: number;
}

export interface PresaleReservationVariant {
  condition: 'SEALED' | 'OPENED';
  paymentType: 'CASH' | 'CARD';
  label: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  addressId?: string | null;
  customerRut?: string | null;
  deliveryMethod?: string | null;
  shippingStreet?: string | null;
  shippingCity?: string | null;
  shippingState?: string | null;
  shippingZip?: string | null;
  shippingCountry?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
  subtotal: number;
  tax: number;
  shipping: number;
  discount: number;
  total: number;
  status: 'PENDING' | 'PROCESSING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED' | 'REFUNDED';
  source: 'ONLINE' | 'POS' | 'INSTAGRAM';
  origin?: string | null;
  trackingNumber?: string | null;
  shippingCompany?: string | null;
  reviewToken?: string | null;
  reviewRequestedAt?: string | null;
  items: OrderItem[];
  payments?: Payment[];
}

export interface Review {
  id: string;
  orderId: string;
  productId: string;
  customerName: string;
  rating: number;
  comment?: string | null;
  photoUrl?: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdAt: string;
  updatedAt?: string;
  productName?: string;
  productImage?: string | null;
  orderNumber?: string;
}

export interface OrderItem {
  id: string;
  productId: string;
  name: string;
  sku: string;
  price: number;
  cost: number;
  quantity: number;
  variantName?: string | null;
  product?: { images: string[] };
}

export interface Payment {
  id: string;
  method: 'CARD' | 'CASH' | 'TRANSFER' | 'GETNET' | 'GETNET_POS';
  status: 'PENDING' | 'APPROVED' | 'DECLINED' | 'CANCELLED' | 'REFUNDED';
  amount: number;
  paidAt?: string;
  getnetPaymentId?: string | null;
  getnetOperationId?: string | null;
  getnetSaleType?: number | null;
  getnetPrintOnPos?: boolean;
  getnetStatus?: string | null;
  getnetResponseCode?: string | null;
  getnetResponseMessage?: string | null;
}

export interface GetnetPaymentLog {
  id: string;
  orderId: string | null;
  orderNumber: string | null;
  paymentId: string | null;
  requestId: string | null;
  event: string;
  gatewayStatus: string | null;
  responseCode: string | null;
  responseMessage: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface CartItem {
  id: string;
  productId: string;
  variantId?: string | null;
  quantity: number;
  product: {
    id: string;
    name: string;
    sku: string;
    price: number;
    images: string[];
    stock: number;
  };
  variant?: {
    id: string;
    name: string;
    options: string[];
    price?: number | null;
  } | null;
}

export interface Cart {
  id: string;
  items: CartItem[];
  subtotal: number;
  itemCount: number;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone?: string;
  joinDate: string;
  totalOrders: number;
  totalSpent: number;
}

export interface CustomersSummary {
  totalSpent: number;
  totalOrders: number;
}

export interface DashboardStats {
  dailySales: number;
  weeklySales: number;
  monthlySales: number;
  revenue: number;
  profit: number;
  inventoryValue: number;
  lowStockItems: number;
  // New fields for date-filtered KPIs
  totalSales?: number;
  totalCost?: number;
  totalMargin?: number;
  marginPercent?: number;
  orderCount?: number;
}

export interface ProductSearchResult {
  id: string;
  name: string;
  sku: string;
  ean: number | null;
}

export interface ProductInventoryInfo {
  productId: string;
  productName: string;
  sku: string;
  ean: number | null;
  currentStock: number;
  totalReceived: number;
  totalSold: number;
  totalRemaining: number;
  expectedRemaining: number;
  discrepancy: number;
}

export interface InventoryDiscrepancyItem extends ProductInventoryInfo {}

export interface InventoryDiscrepancyResponse {
  products: ProductInventoryInfo[];
}

export interface InstagramConversation {
  id: string;
  customerName: string;
  username: string;
  lastMessage: string;
  status: 'ACTIVE' | 'PENDING' | 'RESOLVED';
  unread: boolean;
  handedOver: boolean;
  updatedAt: string;
}

export interface InstagramMessage {
  id: string;
  sender: 'CUSTOMER' | 'BOT' | 'AGENT';
  content: string;
  productId?: string;
  createdAt: string;
}

export interface InstagramFeedPost {
  id: string;
  imageUrl: string;
  link: string;
  caption: string;
  timestamp: string;
}

export interface ReviewTokenPayload {
  orderNumber: string;
  customerName: string;
  items: Array<{
    productId: string;
    name: string;
    variantName?: string | null;
    alreadyReviewed: boolean;
  }>;
}

export interface InventoryItem {
  productId: string;
  productName: string;
  productSku: string;
  totalQuantity: number;
  totalValue: number;
  batches: InventoryBatch[];
}

export interface InventoryBatch {
  id: string;
  batchCode: string;
  quantity: number;
  remaining: number;
  unitCost: number;
  receivedAt: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: 'ADMIN' | 'STAFF' | 'CUSTOMER';
  shipmentsRole?: 'admin' | 'japon' | 'chile' | 'contador';
  phone?: string;
  avatarUrl?: string | null;
  presaleBanned?: boolean;
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'STAFF';
  shipmentsRole: 'admin' | 'japon' | 'chile' | 'contador';
  createdAt: string;
}

export interface Address {
  id: string;
  name: string;
  street: string;
  city: string;
  state: string;
  zipCode: string;
  country: string;
  phone?: string | null;
  isDefault: boolean;
}

// API Error class
export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

type AuthMode = 'auto' | 'customer' | 'admin' | 'public';

function getAuthToken(mode: AuthMode = 'auto') {
  const adminToken = getAdminToken();
  const customerToken = getCustomerToken();

  if (mode === 'public') return null;
  if (mode === 'customer') return customerToken;
  if (mode === 'admin') return adminToken;
  return customerToken || adminToken;
}

// Base fetch function with auth
async function fetchAPI<T>(endpoint: string, options?: RequestInit, authMode: AuthMode = 'auto'): Promise<T> {
  const token = getAuthToken(authMode);

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
      ...options?.headers,
    },
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({ error: 'Request failed' }));
    throw new ApiError(response.status, data.error || response.statusText);
  }

  return response.json();
}

// Auth API
export const authAPI = {
  login: async (email: string, password: string) => {
    const data = await fetchAPI<{ user: User; token: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setCustomerToken(data.token);
    return data;
  },

  register: async (email: string, password: string, name: string, phone?: string) => {
    const data = await fetchAPI<{ user: User; token: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, name, phone }),
    });
    setCustomerToken(data.token);
    return data;
  },

  logout: () => {
    clearCustomerToken();
  },

  getMe: () => fetchAPI<User>('/auth/me', undefined, 'customer'),

  updateProfile: (data: { name?: string; phone?: string }) =>
    fetchAPI<User>('/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(data),
    }, 'customer'),

  uploadAvatar: async (file: File) => {
    const token = getAuthToken('customer');
    const formData = new FormData();
    formData.append('avatar', file);

    const response = await fetch(`${API_BASE}/auth/me/avatar`, {
      method: 'POST',
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: formData,
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({ error: 'Request failed' }));
      throw new ApiError(response.status, data.error || response.statusText);
    }

    return response.json() as Promise<User>;
  },

  googleLogin: async (credential: string) => {
    const data = await fetchAPI<{ user: User; token: string }>('/auth/google', {
      method: 'POST',
      body: JSON.stringify({ credential }),
    });
    setCustomerToken(data.token);
    return data;
  },

  forgotPassword: (email: string) =>
    fetchAPI<{ message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  resetPassword: (token: string, newPassword: string) =>
    fetchAPI<{ message: string }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, newPassword }),
    }),

  addresses: {
    getAll: () => fetchAPI<Address[]>('/auth/me/addresses', undefined, 'customer'),
    create: (data: Omit<Address, 'id'>) =>
      fetchAPI<Address>('/auth/me/addresses', {
        method: 'POST',
        body: JSON.stringify(data),
      }, 'customer'),
    update: (id: string, data: Partial<Omit<Address, 'id'>>) =>
      fetchAPI<Address>(`/auth/me/addresses/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }, 'customer'),
    delete: (id: string) =>
      fetchAPI<{ message: string }>(`/auth/me/addresses/${id}`, {
        method: 'DELETE',
      }, 'customer'),
  },
};

export const maintenanceAPI = {
  getStatus: () => fetchAPI<{ maintenance: boolean }>('/site-maintenance', undefined, 'public'),
  setStatus: (maintenance: boolean) =>
    fetchAPI<{ maintenance: boolean }>(
      '/site-maintenance',
      {
        method: 'PUT',
        body: JSON.stringify({ maintenance }),
      },
      'admin',
    ),
};

export const japanTravelSectionAPI = {
    getStatus: () =>
      fetchAPI<{ enabled: boolean; hasProducts: boolean }>('/site-maintenance/japan-travel-2026', undefined, 'public'),
    setEnabled: (enabled: boolean) =>
      fetchAPI<{ enabled: boolean; hasProducts: boolean }>(
        '/site-maintenance/japan-travel-2026',
        {
          method: 'PUT',
          body: JSON.stringify({ enabled }),
        },
        'admin',
      ),
};

export const offersSectionAPI = {
  getConfig: () =>
    fetchAPI<{ title: string; bannerUrl: string; startDate: string; endDate: string }>(
      '/site-maintenance/offers-config',
      undefined,
      'public',
    ),
  setConfig: (config: { title: string; bannerUrl: string; startDate: string; endDate: string }) =>
    fetchAPI<{ title: string; bannerUrl: string; startDate: string; endDate: string }>(
      '/site-maintenance/offers-config',
      {
        method: 'PUT',
        body: JSON.stringify(config),
      },
      'admin',
    ),
  getTitle: () =>
    fetchAPI<{ title: string }>('/site-maintenance/offers-title', undefined, 'public'),
  setTitle: (title: string) =>
    fetchAPI<{ title: string }>(
      '/site-maintenance/offers-title',
      {
        method: 'PUT',
        body: JSON.stringify({ title }),
      },
      'admin',
    ),
};

  export interface TcgQualityConfigItem {
    name: string;
    code: string;
    active: boolean;
  }

  export interface TcgVariant extends ProductVariant {
    productId: string;
    qualityCode: string;
    sku: string;
    barcode: string;
    barcodeFormat: 'CODE128';
    imageUrl: string;
    price: number;
    priceChartingId?: string | null;
    marketProvider?: string | null;
    marketExternalId?: string | null;
  }

  export interface PokeWalletCandidate {
    id: string;
    name: string;
    collection: string;
    imageUrl?: string;
    marketPrice?: number;
    currency?: 'USD' | 'EUR';
  }

  export interface PriceChartingCandidate {
    id: string;
    name: string;
    collection: string;
    number: string | null;
    language: 'EN' | 'JP' | null;
    loosePriceCents: number | null;
    gradedPriceCents: number | null;
    currency?: 'USD' | 'EUR' | null;
    provider?: 'PRICECHARTING' | 'POKEWALLET';
  }

  export interface TradeInSettings {
    usdClpRate: number | null;
    eurClpRate?: number | null;
    tcgTradeInPercent: number;
    tcgHighStockTradeInPercent: number;
    highStockThreshold: number;
    tcgConditionPercentages: Record<'NM' | 'LP' | 'MP' | 'HP' | 'DMG', number>;
    storeConditionPercentages: Record<'SEALED' | 'OPENED_COMPLETE' | 'INCOMPLETE', number>;
    storeTradeInPercent: number;
    roundingIncrement: number;
  }

  export const tcgQualityConfigAPI = {
    get: () => fetchAPI<{ provisional: boolean; qualities: TcgQualityConfigItem[] }>('/admin/tcg-qualities', undefined, 'admin'),
    save: (qualities: TcgQualityConfigItem[]) =>
      fetchAPI<{ provisional: boolean; qualities: TcgQualityConfigItem[] }>('/admin/tcg-qualities', {
        method: 'PUT',
        body: JSON.stringify({ qualities }),
      }, 'admin'),
  };

  export const tcgVariantAPI = {
    listAdmin: (productId: string) =>
      fetchAPI<{ variants: TcgVariant[] }>(`/tcg/products/${encodeURIComponent(productId)}/variants`, undefined, 'admin'),
    create: (productId: string, data: { qualityCode: string; stock: number; imageUrl: string; price?: number }) =>
      fetchAPI<{ variant: TcgVariant }>(`/tcg/products/${encodeURIComponent(productId)}/variants`, {
        method: 'POST',
        body: JSON.stringify(data),
      }, 'admin'),
    update: (productId: string, variantId: string, data: { qualityCode: string; stock: number; imageUrl: string; price?: number }) =>
      fetchAPI<{ variant: TcgVariant }>(`/tcg/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }, 'admin'),
    remove: (productId: string, variantId: string) =>
      fetchAPI<{ deleted: boolean }>(`/tcg/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}`, {
        method: 'DELETE',
      }, 'admin'),
    getMarketPrice: (productId: string, variantId: string) =>
      fetchAPI<{
        market: { provider: string | null; externalId: string | null; priceChartingId?: string | null; price: number | null; priceClp: number | null; currency: string; updatedAt: string | null };
        history: Array<{ id: string; provider: string; externalId: string | null; marketPrice: number; currency: string; sourceStatus: string; capturedAt: string }>;
      }>(`/tcg/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}/market-price`, undefined, 'admin'),
    setManualMarketPrice: (productId: string, variantId: string, data: { marketPrice: number; currency: 'USD' | 'EUR' | 'CLP'; externalId?: string | null }) =>
      fetchAPI<{ market: { provider: 'MANUAL' | 'PRICECHARTING' | 'POKEWALLET'; externalId: string | null; price: number; priceClp: number | null; currency: string; updatedAt: string } }>(`/tcg/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}/market-price`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }, 'admin'),
    searchPokeWallet: (game: string, query: string) =>
      fetchAPI<{ candidates: PokeWalletCandidate[] }>(`/tcg/pokewallet/search?${new URLSearchParams({ game, q: query })}`, undefined, 'admin'),
    setPokeWalletId: (productId: string, variantId: string, externalId: string | null, searchContext?: { searchQuery: string; searchGame: string }) =>
      fetchAPI<{ provider: 'POKEWALLET'; externalId: string | null }>(`/tcg/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}/pokewallet`, {
        method: 'PUT',
        body: JSON.stringify({ externalId, ...searchContext }),
      }, 'admin'),
    searchPriceCharting: (query: string) =>
      fetchAPI<{ candidates: PriceChartingCandidate[] }>(`/tcg/pricecharting/search?${new URLSearchParams({ q: query })}`, undefined, 'admin'),
    setPriceChartingId: (productId: string, variantId: string, priceChartingId: string | null) =>
      fetchAPI<{ priceChartingId: string | null }>(`/tcg/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}/pricecharting`, {
        method: 'PUT',
        body: JSON.stringify({ priceChartingId }),
      }, 'admin'),
  };

  export interface PriceReviewRow {
    variantId: string;
    productId: string;
    name: string;
    set: string | null;
    state: string | null;
    stock: number;
    cost: number;
    actual: number;
    marketUSDCents: number | null;
    marketPrice: number | null;
    market: number | null;
    marketCurrency: string | null;
    marketUpdatedAt: string | null;
    suggested: number;
    delta: number;
    hasPrintedLabel: boolean;
    labelPrice: number;
    labelNeedsReprint: boolean;
    status: 'PENDING' | 'ACCEPTED' | 'KEPT' | 'MANUAL';
    resolved: boolean;
    resolvedPrice: number | null;
    previousPrice: number | null;
  }

  export interface PriceReviewResponse {
    rows: PriceReviewRow[];
    counters: { review: number; up: number; down: number; below_cost: number; labels: number; all: number };
  }

  export interface PriceHistoryPoint {
    date: string;
    market: number | null;
    salePrice: number;
    cost: number;
    currency: string | null;
  }

  export const pricesAPI = {
    review: (filter: 'review' | 'up' | 'down' | 'below_cost' | 'labels' | 'all' = 'review') =>
      fetchAPI<PriceReviewResponse>(`/prices/review?${new URLSearchParams({ filter })}`, undefined, 'admin'),
    accept: (variantId: string) =>
      fetchAPI<{ variantId: string; status: string; previousPrice: number; resolvedPrice: number }>(`/prices/${encodeURIComponent(variantId)}/accept`, { method: 'POST' }, 'admin'),
    keep: (variantId: string) =>
      fetchAPI<{ variantId: string; status: string; previousPrice: number; resolvedPrice: number }>(`/prices/${encodeURIComponent(variantId)}/keep`, { method: 'POST' }, 'admin'),
    manual: (variantId: string, price: number) =>
      fetchAPI<{ variantId: string; status: string; previousPrice: number; resolvedPrice: number }>(`/prices/${encodeURIComponent(variantId)}/manual`, { method: 'POST', body: JSON.stringify({ price }) }, 'admin'),
    undo: (variantId: string) =>
      fetchAPI<{ variantId: string; status: string; previousPrice: number | null }>(`/prices/${encodeURIComponent(variantId)}/undo`, { method: 'POST' }, 'admin'),
    bulk: (ids: string[], action: 'ACCEPT' | 'KEEP') =>
      fetchAPI<{ applied: number; skipped: number }>('/prices/bulk', { method: 'POST', body: JSON.stringify({ ids, action }) }, 'admin'),
    history: (variantId: string, days = 90) =>
      fetchAPI<{ history: PriceHistoryPoint[] }>(`/prices/${encodeURIComponent(variantId)}/history?${new URLSearchParams({ days: String(days) })}`, undefined, 'admin'),
    reprintLabels: (variantIds: string[]) =>
      fetchAPI<{ printed: number }>('/prices/labels/reprint', { method: 'POST', body: JSON.stringify({ variantIds }) }, 'admin'),
    sync: (variantId?: string) =>
      fetchAPI<{ synced: number; partial: boolean; failed: number; marketPrice?: number | null; marketPriceClp?: number | null; marketCurrency?: string | null; marketUpdatedAt?: string | null }>('/prices/sync', { method: 'POST', ...(variantId ? { body: JSON.stringify({ variantId }) } : {}) }, 'admin'),
  };

  export type MarketProvider = 'PRICECHARTING' | 'POKEWALLET';
  export interface MarketProviderConfig {
    provider: MarketProvider;
    configured: Record<MarketProvider, boolean>;
  }
  export const marketProviderAPI = {
    get: () => fetchAPI<MarketProviderConfig>('/pricecharting/provider', undefined, 'admin'),
    save: (provider: MarketProvider) => fetchAPI<MarketProviderConfig>('/pricecharting/provider', { method: 'PUT', body: JSON.stringify({ provider }) }, 'admin'),
  };

  export const exchangeRateAPI = {
    get: () => fetchAPI<{ rates: { USD: number; EUR: number; CLP: number } }>('/tcg/exchange-rates', undefined, 'admin'),
  };

  export const tradeInAPI = {
    getSettings: () => fetchAPI<TradeInSettings>('/settings/trade-in', undefined, 'admin'),
    getLinkedStock: (externalId: string, provider: MarketProvider = 'PRICECHARTING') =>
      fetchAPI<{ stock: number }>(`/pos/trade-in/${provider === 'POKEWALLET' ? 'pokewallet' : 'pricecharting'}/${encodeURIComponent(externalId)}/stock`, undefined, 'admin'),
    searchCards: (query: string, language: 'ALL' | 'EN' | 'JP', game = 'pokemon') => {
      const params = new URLSearchParams({ q: query, lang: language, game });
      return fetchAPI<{ candidates: PriceChartingCandidate[] }>(`/pricecharting/search?${params}`, undefined, 'admin');
    },
  };

export const addressesAPI = authAPI.addresses;

// Products API
export const productsAPI = {
  getAll: (params?: {
    category?: string;
    status?: string;
    search?: string;
    presale?: boolean;
    featured?: boolean;
    page?: number;
    limit?: number;
  }, authMode: AuthMode = 'auto') => {
    const searchParams = new URLSearchParams();
    if (params?.category) searchParams.set('category', params.category);
    if (params?.status) searchParams.set('status', params.status);
    if (params?.search) searchParams.set('search', params.search);
    if (params?.presale !== undefined) searchParams.set('presale', String(params.presale));
    if (params?.featured !== undefined) searchParams.set('featured', String(params.featured));
    if (params?.page) searchParams.set('page', String(params.page));
    if (params?.limit) searchParams.set('limit', String(params.limit));
    
    const query = searchParams.toString();
    return fetchAPI<{ products: Product[]; pagination: any }>(`/products${query ? `?${query}` : ''}`, undefined, authMode);
  },

  getById: (id: string) => fetchAPI<Product>(`/products/${id}`),
  getByIdAdmin: (id: string) => fetchAPI<Product>(`/products/admin-detail/${id}`, undefined, 'admin'),

  create: (data: Partial<Product> & { initialStock?: number; presaleVariantPrices?: PresaleVariantPrices }) =>
    fetchAPI<Product>('/products', {
      method: 'POST',
      body: JSON.stringify(data),
    }, 'admin'),

  update: (id: string, data: Partial<Product> & { presaleVariantPrices?: PresaleVariantPrices }) =>
    fetchAPI<Product>(`/products/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }, 'admin'),

  delete: (id: string) =>
    fetchAPI<{ message: string }>(`/products/${id}`, { method: 'DELETE' }, 'admin'),

  getCategories: () => fetchAPI<string[]>('/products/meta/categories'),

  hasActiveOffers: () => fetchAPI<{ hasActiveOffers: boolean }>('/products/meta/active-offers'),

  clearAllDiscounts: () => fetchAPI<{ updatedCount: number }>('/products/admin/clear-discounts', {
    method: 'POST',
  }, 'admin'),

  getSections: () => fetchAPI<ProductSectionGroup[]>('/products/meta/sections'),

  createSubsection: (parentCategory: string, name: string) =>
    fetchAPI<ProductSectionChild & { parentCategory: string; isActive: boolean; createdAt: string; updatedAt: string }>(
      '/products/meta/sections',
      {
        method: 'POST',
        body: JSON.stringify({ parentCategory, name }),
      },
      'admin'
    ),

  deleteSubsection: (id: string) =>
    fetchAPI<{ message: string }>(`/products/meta/sections/${id}`, { method: 'DELETE' }, 'admin'),

  getSuggestedSku: (category: string) =>
    fetchAPI<{ sku: string; prefix: string }>(`/products/meta/sku-preview?category=${encodeURIComponent(category)}`, undefined, 'admin'),

  search: async (query: string, limit = 8) => {
    const response = await productsAPI.getAll({ search: query, limit }, 'admin');
    return response.products.map((product) => ({
      id: product.id,
      name: product.name,
      sku: product.sku,
      ean: product.ean ?? null,
    }));
  },

  importCSV: (products: Record<string, string>[], presale = false) =>
    fetchAPI<{ created: number; updated: number; skipped: number; errors: string[] }>(`/products/import${presale ? '?presale=true' : ''}`, {
      method: 'POST',
      body: JSON.stringify({ products }),
    }, 'admin'),

  importPresalesCSV: (products: Record<string, string>[]) =>
    fetchAPI<{ created: number; updated: number; skipped: number; errors: string[] }>('/products/import-presales', {
      method: 'POST',
      body: JSON.stringify({ products }),
    }, 'admin'),

  uploadImages: async (file: File, onProgress?: (pct: number) => void) => {
    const token = getAdminToken() || getCustomerToken();
    const CHUNK_SIZE = 1 * 1024 * 1024; // 1MB per chunk (safe for most proxy limits)
    const totalChunks = Math.ceil(file.size / CHUNK_SIZE);

    // 1. Init session
    const initRes = await fetchAPI<{ uploadId: string }>('/products/upload-images/init', {
      method: 'POST',
      body: JSON.stringify({ totalChunks, filename: file.name }),
    });
    const { uploadId } = initRes;

    // 2. Send chunks sequentially
    for (let i = 0; i < totalChunks; i++) {
      const start = i * CHUNK_SIZE;
      const end = Math.min(start + CHUNK_SIZE, file.size);
      const blob = file.slice(start, end);

      const formData = new FormData();
      formData.append('chunk', blob);

      const chunkRes = await fetch(`${API_BASE}/products/upload-images/chunk`, {
        method: 'POST',
        headers: {
          ...(token && { Authorization: `Bearer ${token}` }),
          'X-Upload-Id': uploadId,
          'X-Chunk-Index': String(i),
        },
        body: formData,
      });
      if (!chunkRes.ok) {
        const err = await chunkRes.json().catch(() => ({ error: 'Chunk failed' }));
        throw new ApiError(chunkRes.status, err.error || 'Error al subir chunk');
      }
      onProgress?.(Math.round(((i + 1) / totalChunks) * 100));
    }

    // 3. Complete — process the ZIP
    return fetchAPI<{ extracted: number; skipped: number; productsUpdated: number; files: string[]; message?: string }>(
      '/products/upload-images/complete',
      { method: 'POST', body: JSON.stringify({ uploadId }) },
    );
  },

  uploadImagesFromDrive: (folderUrl: string) =>
    fetchAPI<{ extracted: number; skipped: number; productsUpdated: number; files: string[]; message?: string }>(
      '/products/upload-images-drive',
      {
        method: 'POST',
        body: JSON.stringify({ folderUrl }),
      },
      'admin'
    ),

  uploadImage: async (file: File) => {
    const token = getAdminToken() || getCustomerToken();
    const formData = new FormData();
    formData.append('image', file);

    const response = await fetch(`${API_BASE}/products/upload-image`, {
      method: 'POST',
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: formData,
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({ error: 'Request failed' }));
      throw new ApiError(response.status, data.error || response.statusText);
    }

    return response.json() as Promise<{ url: string; filename: string }>;
  },
};

// Orders API
export const ordersAPI = {
  getAll: (params?: {
    status?: string;
    source?: string;
    paymentMethod?: string;
    startDate?: string;
    endDate?: string;
    search?: string;
    ean?: string;
    sku?: string;
    productIds?: string[];
    page?: number;
    limit?: number | 'all';
  }) => {
    const searchParams = new URLSearchParams();
    if (params?.status) searchParams.set('status', params.status);
    if (params?.source) searchParams.set('source', params.source);
    if (params?.paymentMethod) searchParams.set('paymentMethod', params.paymentMethod);
    if (params?.startDate) searchParams.set('startDate', params.startDate);
    if (params?.endDate) searchParams.set('endDate', params.endDate);
    if (params?.search) searchParams.set('search', params.search);
    if (params?.ean) searchParams.set('ean', params.ean);
    if (params?.sku) searchParams.set('sku', params.sku);
    if (params?.productIds?.length) searchParams.set('productIds', params.productIds.join(','));
    if (params?.page) searchParams.set('page', String(params.page));
    if (params?.limit !== undefined) searchParams.set('limit', String(params.limit));
    
    const query = searchParams.toString();
    return fetchAPI<{
      orders: Order[];
      pagination: any;
      statusCounts?: Record<string, number>;
    }>(`/orders${query ? `?${query}` : ''}`, undefined, 'admin');
  },

  getById: (id: string) => fetchAPI<Order>(`/orders/${id}`, undefined, 'admin'),

  getForCustomer: (id: string) => fetchAPI<Order>(`/orders/${id}`, undefined, 'customer'),

  updateTotal: (id: string, total: number, expectedTotal: number) =>
    fetchAPI<{ total: number }>(`/orders/${id}/total`, {
      method: 'PATCH',
      body: JSON.stringify({ total, expectedTotal }),
    }, 'admin'),

  updateItemPrice: (id: string, itemId: string, data: { price: number; expectedPrice: number; expectedUpdatedAt: string }) =>
    fetchAPI<{ total: number }>(`/orders/${id}/items/${itemId}/price`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }, 'admin'),

  updateTracking: (id: string, data: { trackingNumber: string; shippingCompany: string }) =>
    fetchAPI<Order>(`/orders/${id}/tracking`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }, 'admin'),

  requestReview: (id: string) =>
    fetchAPI<{ message: string; reviewToken: string; reviewUrl: string }>(`/orders/${id}/request-review`, {
      method: 'POST',
    }, 'admin'),

  create: (data: {
    items: Array<{ productId: string; variantId?: string; quantity: number }>;
    customerName: string;
    customerEmail: string;
    customerPhone?: string;
    addressId?: string;
    customerRut?: string;
    deliveryMethod?: string;
    shipping?: { cost: number };
    shippingAddress?: {
      street: string;
      city: string;
      state: string;
      zipCode: string;
      country: string;
    };
    paymentMethod?: 'credit' | 'debit' | 'cash' | 'transfer';
    notes?: string;
    saleType?: number;
    printOnPos?: boolean;
  }) =>
    fetchAPI<Order>('/orders', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateStatus: (id: string, status: string) =>
    fetchAPI<Order>(`/orders/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }, 'admin'),

  updatePaymentMethod: (id: string, method: Payment['method']) =>
    fetchAPI<Order>(`/orders/${id}/payment-method`, {
      method: 'PATCH',
      body: JSON.stringify({ method }),
    }, 'admin'),

  getMyOrders: () => fetchAPI<Order[]>('/orders/my/orders', undefined, 'customer'),

  deleteById: (id: string) =>
    fetchAPI<{ message: string }>(`/orders/${id}`, { method: 'DELETE' }, 'admin'),
};

// Cart API
export const cartAPI = {
  getCart: () => fetchAPI<Cart>('/cart', undefined, 'customer'),

  addItem: (productId: string, quantity: number, variantId?: string) =>
    fetchAPI<CartItem>('/cart/items', {
      method: 'POST',
      body: JSON.stringify({ productId, quantity, variantId }),
    }, 'customer'),

  updateItem: (itemId: string, quantity: number) =>
    fetchAPI<CartItem>(`/cart/items/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    }, 'customer'),

  removeItem: (itemId: string) =>
    fetchAPI<{ message: string }>(`/cart/items/${itemId}`, { method: 'DELETE' }, 'customer'),

  clearCart: () =>
    fetchAPI<{ message: string }>('/cart', { method: 'DELETE' }, 'customer'),
};

// Inventory API
export const inventoryAPI = {
  getAll: (params?: { productId?: string; lowStock?: boolean }) => {
    const searchParams = new URLSearchParams();
    if (params?.productId) searchParams.set('productId', params.productId);
    if (params?.lowStock) searchParams.set('lowStock', 'true');
    
    const query = searchParams.toString();
    return fetchAPI<{
      inventory: InventoryItem[];
      summary: { totalProducts: number; totalValue: number; lowStockCount: number };
    }>(`/inventory${query ? `?${query}` : ''}`, undefined, 'admin');
  },

  receive: (productId: string, quantity: number, unitCost: number, batchCode?: string) =>
    fetchAPI<InventoryBatch>('/inventory/receive', {
      method: 'POST',
      body: JSON.stringify({ productId, quantity, unitCost, batchCode }),
    }, 'admin'),

  adjust: (batchId: string, adjustment: number, reason?: string) =>
    fetchAPI<InventoryBatch>('/inventory/adjust', {
      method: 'POST',
      body: JSON.stringify({ batchId, adjustment, reason }),
    }, 'admin'),

  getMovements: (params?: {
    productId?: string;
    type?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  }) => {
    const searchParams = new URLSearchParams();
    if (params?.productId) searchParams.set('productId', params.productId);
    if (params?.type) searchParams.set('type', params.type);
    if (params?.startDate) searchParams.set('startDate', params.startDate);
    if (params?.endDate) searchParams.set('endDate', params.endDate);
    if (params?.page) searchParams.set('page', String(params.page));
    if (params?.limit) searchParams.set('limit', String(params.limit));
    
    const query = searchParams.toString();
    return fetchAPI<{ movements: any[]; pagination: any }>(`/inventory/movements${query ? `?${query}` : ''}`, undefined, 'admin');
  },

  importCSV: (batches: Record<string, string>[]) =>
    fetchAPI<{ created: number; skipped: number; errors: string[] }>('/inventory/import', {
      method: 'POST',
      body: JSON.stringify({ batches }),
    }, 'admin'),
};

// POS API
interface POSSaleItem {
  productId: string;
  variantId?: string;
  quantity: number;
  price?: number;
  finalPrice?: number;
  reason?: string | null;
  variantName?: string;
}

export const posAPI = {
  getProducts: (search?: string, category?: string) => {
    const searchParams = new URLSearchParams();
    if (search) searchParams.set('search', search);
    if (category) searchParams.set('category', category);
    
    const query = searchParams.toString();
    return fetchAPI<Product[]>(`/pos/products${query ? `?${query}` : ''}`, undefined, 'admin');
  },

  scanProduct: (code: string) => fetchAPI<Product[]>(`/pos/scan/${code}`, undefined, 'admin'),

  quoteSale: (data: { items: POSSaleItem[]; customerId?: string }) =>
    fetchAPI<{ total: number }>('/pos/sale', {
      method: 'POST',
      body: JSON.stringify({ ...data, preview: true }),
    }, 'admin'),

  createSale: (data: {
    items: POSSaleItem[];
    customerName?: string;
    customerEmail?: string;
    customerPhone?: string;
    customerId?: string;
    paymentMethod: 'CASH' | 'CARD' | 'TRANSFER';
    amountPaid?: number;
    checkoutTotal?: number;
    expectedTotal?: number;
    notes?: string;
    saleType?: number;
    printOnPos?: boolean;
  }) =>
    fetchAPI<Order & { change: number; paymentId?: string; getnetOperationId?: string }>('/pos/sale', {
      method: 'POST',
      body: JSON.stringify(data),
    }, 'admin'),

  createConventionSale: (data: {
    items: Array<{ productId: string; variantId?: string; quantity: number; finalPrice?: number; reason?: string | null; variantName?: string }>;
    payments: Array<{ method: 'CASH' | 'TRANSFER' | 'CARD'; amount: number }>;
    tradeIns: Array<{ kind: string; name: string; value: number; destination: 'inventory' | 'personal'; resalePrice?: number; photoUrl?: string }>;
    customerName?: string;
    customerEmail?: string;
    customerPhone?: string;
    customerId?: string;
  }) => fetchAPI<Order & { change: number }>('/pos/convention-sale', {
    method: 'POST',
    body: JSON.stringify(data),
  }, 'admin'),

  getGetnetStatus: (paymentId: string) =>
    fetchAPI<{ id: string; status: string; orderId: string; orderStatus: string }>('/pos/getnet/status', {
      method: 'POST',
      body: JSON.stringify({ paymentId }),
    }, 'admin'),

  executeGetnetCommand: (data: {
    action: 'POLL' | 'REFUND' | 'CLOSE' | 'DETAILS' | 'RETURN' | 'DUPLICATE' | 'GET_TRANSACTION' | 'C2C_MODE';
    paymentId?: string;
    orderId?: string;
    printOnPos?: boolean;
    operationId?: number;
    authorizationCode?: string;
    amount?: number;
    idPosTxs?: string;
    c2cMode?: boolean;
  }) =>
    fetchAPI<{ action: string; idPosTxs: string; status: string; responseCode: string | null; responseMessage: string | null; getnet: unknown }>('/pos/getnet/command', {
      method: 'POST',
      body: JSON.stringify(data),
    }, 'admin'),

  getGetnetOperations: (params?: { paymentId?: string; orderId?: string; action?: string; limit?: number }) => {
    const query = new URLSearchParams();
    if (params?.paymentId) query.set('paymentId', params.paymentId);
    if (params?.orderId) query.set('orderId', params.orderId);
    if (params?.action) query.set('action', params.action);
    if (params?.limit) query.set('limit', String(params.limit));
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return fetchAPI<{ operations: Array<{
      id: string;
      action: string;
      idPosTxs: string | null;
      operationId: string | null;
      saleType: number | null;
      printOnPos: boolean;
      status: string;
      responseCode: string | null;
      responseMessage: string | null;
      requestJson: unknown;
      responseJson: unknown;
      createdAt: string;
    }> }>(`/pos/getnet/operations${suffix}`, undefined, 'admin');
  },

  getTodaySales: () =>
    fetchAPI<{
      sales: Order[];
      summary: { count: number; totalSales: number; totalItems: number };
    }>('/pos/today', undefined, 'admin'),

  getRegister: () =>
    fetchAPI<{
      total: number;
      byMethod: Record<string, { count: number; total: number }>;
      transactionCount: number;
    }>('/pos/register', undefined, 'admin'),
};

// Analytics API
export const analyticsAPI = {
  getDashboard: (startDate?: string, endDate?: string, productIds?: string[]) => {
    const params = new URLSearchParams();
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    if (productIds?.length) params.set('productIds', productIds.join(','));
    const query = params.toString();
    return fetchAPI<DashboardStats>(`/analytics/dashboard${query ? `?${query}` : ''}`, undefined, 'admin');
  },

  getSalesChart: (paramsInput?: { days?: number; startDate?: string; endDate?: string; productIds?: string[] }) => {
    const params = new URLSearchParams();
    if (paramsInput?.days) params.set('days', String(paramsInput.days));
    if (paramsInput?.startDate) params.set('startDate', paramsInput.startDate);
    if (paramsInput?.endDate) params.set('endDate', paramsInput.endDate);
    if (paramsInput?.productIds?.length) params.set('productIds', paramsInput.productIds.join(','));
    const query = params.toString();
    return fetchAPI<Array<{ date: string; sales: number; revenue: number }>>(`/analytics/sales-chart${query ? `?${query}` : ''}`, undefined, 'admin');
  },

  getInventoryDiscrepancy: (productIds: string[]) => {
    const params = new URLSearchParams();
    params.set('productIds', productIds.join(','));
    return fetchAPI<InventoryDiscrepancyResponse>(`/analytics/inventory-discrepancy?${params.toString()}`, undefined, 'admin');
  },

  getTopProducts: (limit?: number, period?: 'week' | 'month' | 'year') => {
    const searchParams = new URLSearchParams();
    if (limit) searchParams.set('limit', String(limit));
    if (period) searchParams.set('period', period);
    
    const query = searchParams.toString();
    return fetchAPI<Array<{ name: string; sales: number; revenue: number }>>(`/analytics/top-products${query ? `?${query}` : ''}`, undefined, 'admin');
  },

  getOrdersBySource: (period?: 'week' | 'month') => {
    const query = period ? `?period=${period}` : '';
    return fetchAPI<Array<{ source: string; count: number; total: number }>>(`/analytics/orders-by-source${query}`, undefined, 'admin');
  },

  getOrdersByStatus: () =>
    fetchAPI<Array<{ status: string; count: number }>>('/analytics/orders-by-status', undefined, 'admin'),
};

// Customers API
export const customersAPI = {
  create: (data: { name: string; email?: string; phone?: string }) =>
    fetchAPI<Customer>('/customers', {
      method: 'POST',
      body: JSON.stringify(data),
    }, 'admin'),

  getAll: (params?: { search?: string; page?: number; limit?: number }) => {
    const searchParams = new URLSearchParams();
    if (params?.search) searchParams.set('search', params.search);
    if (params?.page) searchParams.set('page', String(params.page));
    if (params?.limit) searchParams.set('limit', String(params.limit));
    
    const query = searchParams.toString();
    return fetchAPI<{ customers: Customer[]; summary: CustomersSummary; pagination: any }>(`/customers${query ? `?${query}` : ''}`, undefined, 'admin');
  },

  getById: (id: string) => fetchAPI<Customer & { recentOrders: Order[] }>(`/customers/${id}`, undefined, 'admin'),

  getTopCustomers: (limit?: number) => {
    const query = limit ? `?limit=${limit}` : '';
    return fetchAPI<Customer[]>(`/customers/stats/top${query}`, undefined, 'admin');
  },
};

// Instagram API
export const instagramAPI = {
  getConversations: (params?: { status?: string; search?: string }) => {
    const searchParams = new URLSearchParams();
    if (params?.status) searchParams.set('status', params.status);
    if (params?.search) searchParams.set('search', params.search);
    
    const query = searchParams.toString();
    return fetchAPI<InstagramConversation[]>(`/instagram/conversations${query ? `?${query}` : ''}`, undefined, 'admin');
  },

  getConversation: (id: string) =>
    fetchAPI<InstagramConversation & { messages: InstagramMessage[] }>(`/instagram/conversations/${id}`, undefined, 'admin'),

  sendMessage: (conversationId: string, content: string, productId?: string) =>
    fetchAPI<InstagramMessage>(`/instagram/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content, productId }),
    }, 'admin'),

  takeOver: (conversationId: string) =>
    fetchAPI<InstagramConversation>(`/instagram/conversations/${conversationId}/takeover`, {
      method: 'POST',
    }, 'admin'),

  returnToBot: (conversationId: string) =>
    fetchAPI<InstagramConversation>(`/instagram/conversations/${conversationId}/return-to-bot`, {
      method: 'POST',
    }, 'admin'),

  updateStatus: (conversationId: string, status: 'ACTIVE' | 'PENDING' | 'RESOLVED') =>
    fetchAPI<InstagramConversation>(`/instagram/conversations/${conversationId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }, 'admin'),

  getStats: () =>
    fetchAPI<{
      activeConversations: number;
      pendingConversations: number;
      todayConversations: number;
      todayMessages: number;
      conversionRate: number;
      avgResponseTime: string;
    }>('/instagram/stats', undefined, 'admin'),

  getHealth: () =>
    fetchAPI<{
      connected: boolean;
      pageId?: string;
      pageName?: string;
      tokenValid?: boolean;
      tokenExpires?: string;
      scopes?: string[];
      error?: string;
      code?: number;
    }>('/instagram/health', undefined, 'admin'),

  getFeed: () =>
    fetchAPI<{
      posts: InstagramFeedPost[];
      username: string;
      source: 'instagram' | 'placeholder';
    }>('/instagram/feed', undefined, 'public'),
};

export const reviewsAPI = {
  getAll: (params?: { status?: 'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'; limit?: number }, authMode: AuthMode = 'public') => {
    const searchParams = new URLSearchParams();
    if (params?.status) searchParams.set('status', params.status);
    if (params?.limit) searchParams.set('limit', String(params.limit));

    const query = searchParams.toString();
    return fetchAPI<Review[]>(`/reviews${query ? `?${query}` : ''}`, undefined, authMode);
  },

  adminList: (params?: { status?: 'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'; search?: string; page?: number; limit?: number }) => {
    const query = new URLSearchParams();
    if (params?.status) query.set('status', params.status);
    if (params?.search) query.set('search', params.search);
    if (params?.page) query.set('page', String(params.page));
    if (params?.limit) query.set('limit', String(params.limit));
    return fetchAPI<{ reviews: Review[]; pagination: { page: number; limit: number; total: number; totalPages: number }; statusCounts: Record<'PENDING' | 'APPROVED' | 'REJECTED', number> }>(`/reviews/admin/list${query.size ? `?${query}` : ''}`, undefined, 'admin');
  },

  getByToken: (token: string) =>
    fetchAPI<ReviewTokenPayload>(`/reviews/token/${token}`, undefined, 'public'),

  create: (data: { token: string; productId: string; rating: number; comment?: string; photoUrl?: string }) =>
    fetchAPI<Review>('/reviews', {
      method: 'POST',
      body: JSON.stringify(data),
    }, 'public'),

  updateStatus: (id: string, status: 'PENDING' | 'APPROVED' | 'REJECTED') =>
    fetchAPI<Review>(`/reviews/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }, 'admin'),

  uploadPhoto: async (file: File) => {
    const formData = new FormData();
    formData.append('file', file);

    const response = await fetch(`${API_BASE}/upload`, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({ error: 'Request failed' }));
      throw new ApiError(response.status, data.error || response.statusText);
    }

    return response.json() as Promise<{ url: string }>;
  },
};

// Payments API
export const paymentsAPI = {
  checkout: (orderId: string, paymentMethod?: 'credit' | 'debit' | 'cash' | 'transfer') =>
    fetchAPI<{ paymentId: string; checkoutUrl?: string; requestId?: number | string; status: string; mode: string }>('/payments/checkout', {
      method: 'POST',
      body: JSON.stringify({ orderId, paymentMethod }),
    }),

  querySession: (params: { requestId?: number; paymentId?: string }) =>
    fetchAPI<{
      id: string;
      status: string;
      orderId: string;
      orderStatus: string;
      getnetStatus?: string;
      responseCode?: string | null;
      responseMessage?: string | null;
    }>('/payments/getnet/query', {
      method: 'POST',
      body: JSON.stringify(params),
    }),

  getnetLogs: (params?: { search?: string; event?: string; page?: number; limit?: number }) => {
    const query = new URLSearchParams();
    if (params?.search) query.set('search', params.search);
    if (params?.event) query.set('event', params.event);
    if (params?.page) query.set('page', String(params.page));
    if (params?.limit) query.set('limit', String(params.limit));
    return fetchAPI<{
      logs: GetnetPaymentLog[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(`/payments/getnet/logs${query.size ? `?${query}` : ''}`, undefined, 'admin');
  },

  getStatus: (paymentId: string) =>
    fetchAPI<Payment & { order: { orderNumber: string; status: string } }>(`/payments/${paymentId}/status`),

  processManual: (data: {
    orderId: string;
    method: 'CASH' | 'CARD' | 'TRANSFER';
    amount: number;
    cardLast4?: string;
    cardBrand?: string;
  }) =>
    fetchAPI<Payment>('/payments/manual', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  confirmManual: (paymentId: string) =>
    fetchAPI<Payment & { order: { id: string; status: string } }>(`/payments/${paymentId}/confirm`, {
      method: 'PATCH',
    }),

  refund: (paymentId: string, amount?: number, reason?: string) =>
    fetchAPI<{ message: string }>(`/payments/${paymentId}/refund`, {
      method: 'POST',
      body: JSON.stringify({ amount, reason }),
    }),
};

// Wishlist API
export interface WishlistItem {
  id: string;
  productId: string;
  createdAt: string;
  product: {
    id: string;
    name: string;
    sku: string;
    price: number;
    images: string[];
    category: string;
    stock: number;
    status: string;
  };
}

export const wishlistAPI = {
  getAll: () => fetchAPI<WishlistItem[]>('/wishlist', undefined, 'customer'),

  add: (productId: string) =>
    fetchAPI<{ id: string }>(`/wishlist/${productId}`, { method: 'POST' }, 'customer'),

  remove: (productId: string) =>
    fetchAPI<{ message: string }>(`/wishlist/${productId}`, { method: 'DELETE' }, 'customer'),

  check: (productId: string) =>
    fetchAPI<{ isFavorite: boolean }>(`/wishlist/check/${productId}`, undefined, 'customer'),
};

// Presale API
export type PresaleStatus = 'PENDING' | 'NOTIFIED' | 'PAID' | 'EXPIRED' | 'CANCELLED';

export interface PresaleReservation {
  id: string;
  userId: string;
  productId: string;
  quantity: number;
  reservedPrice: number | null;
  variantKey?: string;
  variant?: PresaleReservationVariant | null;
  status: PresaleStatus;
  notifiedAt: string | null;
  expiresAt: string | null;
  paidAt: string | null;
  cancelledAt?: string | null;
  cancellationReason?: string | null;
  cancelledBy?: string | null;
  createdAt: string;
  product: {
    id: string;
    name: string;
    sku: string;
    price: number;
    images: string[];
    status: string;
    isPresale: boolean;
    presaleEndDate: string | null;
    presaleMaxQty: number | null;
  };
}

export interface AdminPresaleReservation {
  id: string;
  userId: string;
  productId: string;
  quantity: number;
  reservedPrice: number | null;
  variantKey?: string;
  variant?: PresaleReservationVariant | null;
  status: PresaleStatus;
  notifiedAt: string | null;
  expiresAt: string | null;
  paidAt: string | null;
  cancelledAt?: string | null;
  cancellationReason?: string | null;
  cancelledBy?: string | null;
  createdAt: string;
  user: { id: string; name: string; email: string; presaleBanned?: boolean };
  order?: {
    id: string;
    orderNumber: string;
    shippingStreet?: string | null;
    shippingCity?: string | null;
    shippingState?: string | null;
    shippingZip?: string | null;
    shippingCountry?: string | null;
  } | null;
  product: {
    id: string;
    name: string;
    sku: string;
    price: number;
    images: string[];
    presaleAvailQty: number | null;
    presaleMaxQty: number | null;
    presalePaymentHours: number;
  };
}

export const presaleAPI = {
  /** Reserve a presale product (authenticated) */
  reserve: (productId: string, quantity: number, items?: Array<{ variantId: string; quantity: number }>) =>
    fetchAPI<{ reservation: PresaleReservation; reservations: PresaleReservation[] }>(`/presale/reserve/${productId}`, {
      method: 'POST',
      body: JSON.stringify(items ? { items } : { quantity }),
    }, 'customer'),

  /** Customer self-cancel is disabled; only admins can cancel a reservation */
  cancelReservation: (productId: string) =>
    fetchAPI<{ message: string }>(`/presale/reserve/${productId}`, { method: 'DELETE' }, 'customer'),

  /** Get logged-in user's reservations */
  getMyReservations: () =>
    fetchAPI<{ reservations: PresaleReservation[] }>('/presale/my', undefined, 'customer'),

  // ── Admin ──
  adminList: (params?: { productId?: string; status?: string; search?: string; page?: number; limit?: number }) => {
    const sp = new URLSearchParams();
    if (params?.productId) sp.set('productId', params.productId);
    if (params?.status) sp.set('status', params.status);
    if (params?.search) sp.set('search', params.search);
    if (params?.page) sp.set('page', String(params.page));
    if (params?.limit) sp.set('limit', String(params.limit));
    const q = sp.toString();
    return fetchAPI<{ reservations: AdminPresaleReservation[]; pagination: any }>(
      `/presale/admin/list${q ? `?${q}` : ''}`,
      undefined,
      'admin'
    );
  },

  /** Admin: global active reservation counts grouped by product */
  adminProductReservationCounts: () =>
    fetchAPI<{ countsByProduct: Record<string, number> }>('/presale/admin/product-reservation-counts', undefined, 'admin'),

  /** Confirm arrived quantity → notify FIFO subset of PENDING reservers */
  confirmArrival: (productId: string, arrivedQty?: number) =>
    fetchAPI<{ message: string; notified: number; pendingBefore?: number; pendingAfter?: number; partial?: boolean }>(`/presale/admin/confirm-arrival/${productId}`, {
      method: 'POST',
      body: JSON.stringify(arrivedQty ? { arrivedQty } : {}),
    }, 'admin'),

  /** Convert presale into regular product and enable immediate sale */
  releaseForSale: (productId: string) =>
    fetchAPI<{ message: string; product: Product; releasedReservations: number }>(`/presale/admin/release-for-sale/${productId}`, {
      method: 'PATCH',
    }, 'admin'),

  /** Release expired NOTIFIED reservations → restore stock */
  releaseExpired: () =>
    fetchAPI<{ message: string; released: number }>('/presale/admin/release-expired', {
      method: 'POST',
    }, 'admin'),

  /** Manually mark a reservation as paid */
  markPaid: (reservationId: string) =>
    fetchAPI<{ reservation: AdminPresaleReservation }>(`/presale/admin/mark-paid/${reservationId}`, {
      method: 'PATCH',
    }, 'admin'),

  /** Admin: change the locked price of a PENDING, NOTIFIED, or PAID reservation */
  updateReservationPrice: (reservationId: string, price: number) =>
    fetchAPI<{
      message: string;
      reservation: { id: string; reservedPrice: number | null };
      orderUpdated: boolean;
      paymentUpdated: boolean;
      orderNumber: string | null;
    }>(
      `/presale/admin/reservation-price/${reservationId}`,
      { method: 'PATCH', body: JSON.stringify({ price }) },
      'admin'
    ),

  /** Admin: switch the condition of an unpaid reservation while preserving its payment type and price */
  updateReservationCondition: (reservationId: string, condition: 'SEALED' | 'OPENED') =>
    fetchAPI<{
      message: string;
      reservation: {
        id: string;
        variantKey: string;
        variant: PresaleReservationVariant;
      };
    }>(
      `/presale/admin/reservation-condition/${reservationId}`,
      { method: 'PATCH', body: JSON.stringify({ condition }) },
      'admin'
    ),

  /** Admin: reset a notified reservation's payment window from now */
  updateReservationExpiration: (reservationId: string, hours: number) =>
    fetchAPI<{
      message: string;
      reservation: { id: string; expiresAt: string };
    }>(
      `/presale/admin/reservation-expiration/${reservationId}`,
      { method: 'PATCH', body: JSON.stringify({ hours }) },
      'admin'
    ),

  /** Admin: cancel a reservation, store the reason, and optionally ban the user */
  adminCancelReservation: (reservationId: string, reason: string, banUser = false) =>
    fetchAPI<{ message: string; reservation: AdminPresaleReservation }>(`/presale/admin/cancel/${reservationId}`, {
      method: 'PATCH',
      body: JSON.stringify({ reason, banUser }),
    }, 'admin'),

  /** Admin: block a user from future presales */
  blockUserAccess: (userId: string) =>
    fetchAPI<{ message: string; user: User }>(`/presale/admin/block-access/${userId}`, {
      method: 'PATCH',
    }, 'admin'),

  /** Admin: restore presale access for a blocked user */
  restoreUserAccess: (userId: string) =>
    fetchAPI<{ message: string; user: User }>(`/presale/admin/restore-access/${userId}`, {
      method: 'PATCH',
    }, 'admin'),

  /** Legacy hard delete for cleanup */
  adminDeleteReservation: (reservationId: string) =>
    fetchAPI<{ message: string }>(`/presale/admin/reservation/${reservationId}`, {
      method: 'DELETE',
    }, 'admin'),
};

export const adminUsersAPI = {
  getAll: (params?: { search?: string; page?: number; limit?: number }) => {
    const searchParams = new URLSearchParams();
    if (params?.search) searchParams.set('search', params.search);
    if (params?.page) searchParams.set('page', String(params.page));
    if (params?.limit) searchParams.set('limit', String(params.limit));
    const query = searchParams.toString();
    return fetchAPI<{ users: AdminUser[]; pagination: any }>(`/admin/users${query ? `?${query}` : ''}`, undefined, 'admin');
  },

  create: (data: {
    name: string;
    email: string;
    password: string;
    role: 'ADMIN' | 'STAFF';
    shipmentsRole: 'admin' | 'japon' | 'chile' | 'contador';
  }) =>
    fetchAPI<AdminUser>('/admin/users', {
      method: 'POST',
      body: JSON.stringify(data),
    }, 'admin'),

  update: (id: string, data: {
    name?: string;
    password?: string;
    role?: 'ADMIN' | 'STAFF';
    shipmentsRole?: 'admin' | 'japon' | 'chile' | 'contador';
  }) =>
    fetchAPI<AdminUser>(`/admin/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }, 'admin'),
};
