import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { cartAPI, CartItem, Product } from '../lib/api';
import { getCustomerToken } from './authStorage';
import { getDiscountedPrice, getProductBasePrice, getProductDiscountPercent } from './productPricing';

interface LocalCartItem {
  id: string;
  productId: string;
  variantId?: string | null;
  quantity: number;
  name: string;
  price: number;
  originalPrice?: number;
  discountPercent?: number;
  image?: string;
  variant?: string;
  stock?: number;
  isPresale?: boolean;
}

interface CartState {
  items: LocalCartItem[];
  isLoading: boolean;
  
  // Actions
  addItem: (product: Product, quantity?: number, variantId?: string, variantName?: string) => void;
  updateQuantity: (id: string, quantity: number) => void;
  removeItem: (id: string) => void;
  clearCart: () => void;
  /** Quita preventas del carrito que ya no tienen una reserva NOTIFIED (p. ej. canceladas o vencidas) */
  removeUnreservedPresaleItems: (notifiedReservationKeys: Set<string>) => string[];
  
  // Computed
  getSubtotal: () => number;
  getItemCount: () => number;
  
  // Sync with backend (for logged in users)
  syncWithBackend: () => Promise<void>;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      isLoading: false,

      addItem: (product, quantity = 1, variantId, variantName) => {
        const originalPrice = getProductBasePrice(product, variantId);
        const discountPercent = getProductDiscountPercent(product);
        const price = getDiscountedPrice(originalPrice, discountPercent);

        set((state) => {
          const existingIndex = state.items.findIndex(
            (item) => item.productId === product.id && item.variantId === (variantId || null)
          );

          if (existingIndex >= 0) {
            const newItems = [...state.items];
            const existing = newItems[existingIndex];
            const maxStock = existing.stock ?? Infinity;
            newItems[existingIndex] = {
              ...existing,
              quantity: Math.min(existing.quantity + quantity, maxStock),
              price,
              originalPrice,
              discountPercent,
            };
            return { items: newItems };
          }

          const variantData = variantId ? product.variants?.find(v => v.id === variantId) : undefined;
          const variantStock = variantData?.stock;

          return {
            items: [
              ...state.items,
              {
                id: `${product.id}-${variantId || 'default'}-${Date.now()}`,
                productId: product.id,
                variantId: variantId || null,
                quantity,
                name: product.name,
                price,
                originalPrice,
                discountPercent,
                image: product.images[0],
                variant: variantName,
                stock: variantStock ?? product.stock,
                isPresale: product.isPresale,
              },
            ],
          };
        });
      },

      removeUnreservedPresaleItems: (notifiedReservationKeys) => {
        const removed = get().items.filter(
          (item) => item.isPresale && !notifiedReservationKeys.has(`${item.productId}:${item.variantId ?? ''}`),
        );
        if (removed.length > 0) {
          set((state) => ({ items: state.items.filter((item) => !removed.some((r) => r.id === item.id)) }));
        }
        return removed.map((item) => item.name);
      },

      updateQuantity: (id, quantity) => {
        set((state) => {
          if (quantity <= 0) {
            return { items: state.items.filter((item) => item.id !== id) };
          }
          return {
            items: state.items.map((item) =>
              item.id === id ? { ...item, quantity } : item
            ),
          };
        });
      },

      removeItem: (id) => {
        set((state) => ({
          items: state.items.filter((item) => item.id !== id),
        }));
      },

      clearCart: () => {
        set({ items: [] });
      },

      getSubtotal: () => {
        const { items } = get();
        return items.reduce((sum, item) => sum + item.price * item.quantity, 0);
      },

      getItemCount: () => {
        const { items } = get();
        return items.reduce((sum, item) => sum + item.quantity, 0);
      },

      syncWithBackend: async () => {
        const token = getCustomerToken();
        if (!token) return;

        set({ isLoading: true });
        try {
          const cart = await cartAPI.getCart();
          const items: LocalCartItem[] = cart.items.map((item: CartItem) => ({
            id: item.id,
            productId: item.productId,
            variantId: item.variantId,
            quantity: item.quantity,
            name: item.product.name,
            price: getDiscountedPrice(
              getProductBasePrice(item.product, item.variantId),
              getProductDiscountPercent(item.product),
            ),
            originalPrice: getProductBasePrice(item.product, item.variantId),
            discountPercent: getProductDiscountPercent(item.product),
            image: item.product.images[0],
            variant: item.variant ? `${item.variant.name}: ${item.variant.options.join(', ')}` : undefined,
          }));
          set({ items });
        } catch (error) {
          console.error('Failed to sync cart with backend:', error);
        } finally {
          set({ isLoading: false });
        }
      },
    }),
    {
      name: 'hobbyzamora-cart',
    }
  )
);

// POS Cart Store (separate from customer cart)
export interface POSCartItem {
  id: string;
  productId: string;
  variantId: string | null;
  name: string;
  price: number;
  originalPrice: number;
  listPrice: number;
  floorPrice: number;
  marketPrice?: number | null;
  marketPriceClp?: number | null;
  marketCurrency?: string | null;
  marketUpdatedAt?: string | null;
  discountPercent?: number;
  finalPrice?: number;
  isPresale?: boolean;
  reason?: 'Cliente frecuente' | 'Volumen' | 'Condición' | 'Competencia' | 'Otro' | null;
  quantity: number;
  stock?: number;
  sku: string;
  image?: string;
  variantLabel?: string;
}

export interface POSTradeIn {
  id: string;
  kind: string;
  name: string;
  value: number;
  destination: 'inventory' | 'personal';
  resalePrice?: number;
  photoUrl?: string;
}

export interface POSPayments {
  cash: number;
  card: number;
  transfer: number;
}

interface POSCartState {
  items: POSCartItem[];
  tradeIns: POSTradeIn[];
  payments: POSPayments;
  isConventionSale: boolean;
  negotiationItemId: string | null;
  
  addItem: (product: Product) => void;
  addPOSItem: (item: POSCartItem) => void;
  updateQuantity: (id: string, quantity: number) => void;
  updatePOSItem: (id: string, updates: Partial<POSCartItem>) => void;
  removeItem: (id: string) => void;
  removePOSItem: (id: string) => void;
  clearCart: () => void;
  setTradeIns: (tradeIns: POSTradeIn[]) => void;
  setPayments: (payments: POSPayments) => void;
  setConventionSale: (enabled: boolean) => void;
  setNegotiationItemId: (id: string | null) => void;
  
  getSubtotal: () => number;
  getTotal: () => number; // With tax
  getItemCount: () => number;
}

export const usePOSCartStore = create<POSCartState>()(
  persist(
    (set, get) => ({
      items: [],
      tradeIns: [],
      payments: { cash: 0, card: 0, transfer: 0 },
      isConventionSale: false,
      negotiationItemId: null,

      addItem: (product) => {
        const price = Number(product.price);
        get().addPOSItem({
          id: product.id,
          productId: product.id,
          variantId: null,
          name: product.name,
          price,
          originalPrice: price,
          listPrice: price,
          floorPrice: 0,
          discountPercent: 0,
          isPresale: product.isPresale,
          quantity: 1,
          sku: product.sku,
          image: product.images[0],
        });
      },

      addPOSItem: (item) => set((state) => {
        const existing = state.items.find((current) => current.id === item.id);
        if (existing) {
          return { items: state.items.map((current) => current.id === item.id
            ? { ...current, quantity: current.quantity + item.quantity }
            : current) };
        }
        return { items: [...state.items, item] };
      }),

      updateQuantity: (id, quantity) => set((state) => ({
        items: quantity <= 0
          ? state.items.filter((item) => item.id !== id)
          : state.items.map((item) => item.id === id ? { ...item, quantity } : item),
      })),

      updatePOSItem: (id, updates) => set((state) => ({
        items: state.items.map((item) => item.id === id ? { ...item, ...updates } : item),
      })),

      removeItem: (id) => set((state) => ({ items: state.items.filter((item) => item.id !== id) })),
      removePOSItem: (id) => set((state) => ({
        items: state.items.filter((item) => item.id !== id),
        negotiationItemId: state.negotiationItemId === id ? null : state.negotiationItemId,
        isConventionSale: state.items.length <= 1 ? false : state.isConventionSale,
      })),
      clearCart: () => set({
        items: [],
        tradeIns: [],
        payments: { cash: 0, card: 0, transfer: 0 },
        isConventionSale: false,
        negotiationItemId: null,
      }),
      setTradeIns: (tradeIns) => set({ tradeIns }),
      setPayments: (payments) => set({ payments }),
      setConventionSale: (isConventionSale) => set({ isConventionSale }),
      setNegotiationItemId: (negotiationItemId) => set({ negotiationItemId }),

      getSubtotal: () => get().items.reduce((sum, item) => sum + item.price * item.quantity, 0),
      getTotal: () => get().getSubtotal(),
      getItemCount: () => get().items.reduce((sum, item) => sum + item.quantity, 0),
    }),
    {
      name: 'hobbyzamora-pos-cart',
      storage: createJSONStorage(() => sessionStorage),
      partialize: (state) => ({
        items: state.items,
        tradeIns: state.tradeIns,
        payments: state.payments,
        isConventionSale: state.isConventionSale,
        negotiationItemId: state.negotiationItemId,
      }),
    },
  ),
);
