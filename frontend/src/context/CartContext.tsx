import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { ProductSize, ProductType, PublicProductListItem } from '../types/api';
import { useToast } from './ToastContext';

const CART_STORAGE_KEY = 'plantshop_cart_v1';
const MAX_CART_ITEMS = 20;
const MAX_ITEM_QUANTITY = 99;

export interface CartItem {
  productId: string;
  name: string;
  price: number;
  productType: ProductType;
  size: ProductSize | null;
  thumbnailUrl: string | null;
  stock: number;
  quantity: number;
}

export type CartProductInput = Pick<
  PublicProductListItem,
  'id' | 'name' | 'price' | 'productType' | 'size' | 'thumbnailUrl' | 'stock'
>;

interface CartContextValue {
  items: CartItem[];
  shoppingPlanId: string | null;
  totalItems: number;
  subtotal: number;
  addItem: (product: CartProductInput, quantity?: number) => void;
  loadPlanItems: (planId: string, planItems: CartItem[]) => void;
  clearShoppingPlanId: () => void;
  updateQuantity: (productId: string, quantity: number) => void;
  removeItem: (productId: string) => void;
  clearCart: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

interface StoredCartState {
  items: CartItem[];
  shoppingPlanId: string | null;
}

function isValidCartItem(item: unknown): item is CartItem {
  return (
    typeof item === 'object' &&
    item !== null &&
    typeof (item as CartItem).productId === 'string' &&
    typeof (item as CartItem).quantity === 'number' &&
    (item as CartItem).quantity > 0
  );
}

function loadInitialCartState(): StoredCartState {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return { items: [], shoppingPlanId: null };
    const parsed = JSON.parse(raw) as unknown;

    // Backward-compatible with V1 array format in localStorage (plantshop_cart_v1).
    if (Array.isArray(parsed)) {
      return {
        items: parsed.filter(isValidCartItem),
        shoppingPlanId: null,
      };
    }

    if (typeof parsed === 'object' && parsed !== null) {
      const obj = parsed as { items?: unknown; shoppingPlanId?: unknown };
      const validItems = Array.isArray(obj.items) ? obj.items.filter(isValidCartItem) : [];
      return {
        items: validItems,
        shoppingPlanId:
          validItems.length > 0 &&
          typeof obj.shoppingPlanId === 'string' &&
          obj.shoppingPlanId.length > 0
            ? obj.shoppingPlanId
            : null,
      };
    }

    return { items: [], shoppingPlanId: null };
  } catch {
    return { items: [], shoppingPlanId: null };
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [initialState] = useState<StoredCartState>(loadInitialCartState);
  const [items, setItems] = useState<CartItem[]>(initialState.items);
  const [shoppingPlanId, setShoppingPlanId] = useState<string | null>(
    initialState.shoppingPlanId,
  );
  const itemsRef = useRef<CartItem[]>(items);
  const { showToast } = useToast();

  useEffect(() => {
    itemsRef.current = items;
    try {
      const payload: StoredCartState = { items, shoppingPlanId };
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors.
    }
  }, [items, shoppingPlanId]);

  const addItem = useCallback(
    (product: CartProductInput, quantity = 1) => {
      if (product.stock <= 0) {
        showToast({
          type: 'error',
          title: 'Sản phẩm đã hết hàng',
          description: product.name,
        });
        return;
      }

      const safeQty = Math.max(1, Math.min(MAX_ITEM_QUANTITY, Math.floor(quantity)));
      const current = itemsRef.current;
      const existingIndex = current.findIndex((item) => item.productId === product.id);

      if (existingIndex >= 0) {
        const existing = current[existingIndex];
        const maxAllowed = Math.min(MAX_ITEM_QUANTITY, product.stock);
        const nextQuantity = Math.min(maxAllowed, existing.quantity + safeQty);
        const updated = [...current];
        updated[existingIndex] = {
          ...existing,
          price: product.price,
          stock: product.stock,
          thumbnailUrl: product.thumbnailUrl,
          quantity: nextQuantity,
        };
        itemsRef.current = updated;
        setItems(updated);
        showToast({
          type: 'success',
          title: 'Đã thêm vào giỏ hàng',
          description: product.name,
        });
        return;
      }

      if (current.length >= MAX_CART_ITEMS) {
        showToast({
          type: 'error',
          title: 'Giỏ hàng đã đạt tối đa 20 loại sản phẩm',
        });
        return;
      }

      const initialQty = Math.min(safeQty, Math.min(MAX_ITEM_QUANTITY, product.stock));
      const nextItems: CartItem[] = [
        ...current,
        {
          productId: product.id,
          name: product.name,
          price: product.price,
          productType: product.productType,
          size: product.size,
          thumbnailUrl: product.thumbnailUrl,
          stock: product.stock,
          quantity: initialQty,
        },
      ];
      itemsRef.current = nextItems;
      setItems(nextItems);
      showToast({
        type: 'success',
        title: 'Đã thêm vào giỏ hàng',
        description: product.name,
      });
    },
    [showToast],
  );

  const updateQuantity = useCallback((productId: string, quantity: number) => {
    const next = itemsRef.current.map((item) => {
      if (item.productId !== productId) return item;
      const maxAllowed = Math.max(1, Math.min(MAX_ITEM_QUANTITY, item.stock));
      const clamped = Math.max(1, Math.min(maxAllowed, Math.floor(quantity)));
      return { ...item, quantity: clamped };
    });
    itemsRef.current = next;
    setItems(next);
  }, []);

  const removeItem = useCallback((productId: string) => {
    const next = itemsRef.current.filter((item) => item.productId !== productId);
    itemsRef.current = next;
    setItems(next);
    if (next.length === 0) {
      setShoppingPlanId(null);
    }
  }, []);

  const clearCart = useCallback(() => {
    itemsRef.current = [];
    setItems([]);
    setShoppingPlanId(null);
  }, []);

  const clearShoppingPlanId = useCallback(() => {
    setShoppingPlanId(null);
  }, []);

  const loadPlanItems = useCallback(
    (planId: string, planItems: CartItem[]) => {
      const validItems = planItems
        .filter((item) => item.stock > 0 && item.quantity > 0)
        .slice(0, MAX_CART_ITEMS)
        .map((item) => ({
          ...item,
          quantity: Math.max(1, Math.min(MAX_ITEM_QUANTITY, Math.min(item.stock, item.quantity))),
        }));

      if (validItems.length === 0) {
        showToast({
          type: 'error',
          title: 'Không có sản phẩm khả dụng để nạp vào giỏ',
          description: 'Các sản phẩm trong kế hoạch hiện đã hết hàng hoặc ngừng kinh doanh.',
        });
        return;
      }

      itemsRef.current = validItems;
      setItems(validItems);
      setShoppingPlanId(planId);
      showToast({
        type: 'success',
        title: 'Đã nạp kế hoạch mua sắm vào giỏ hàng',
        description: `Đã thêm ${validItems.length} sản phẩm khả dụng.`,
      });
    },
    [showToast],
  );

  const totalItems = useMemo(
    () => items.reduce((sum, item) => sum + item.quantity, 0),
    [items],
  );

  const subtotal = useMemo(
    () => items.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [items],
  );

  return (
    <CartContext.Provider
      value={{
        items,
        shoppingPlanId,
        totalItems,
        subtotal,
        addItem,
        loadPlanItems,
        clearShoppingPlanId,
        updateQuantity,
        removeItem,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used within CartProvider');
  }
  return ctx;
}
