/**
 * The customer's food cart: one restaurant at a time. Only ids and quantities are kept; names and prices always
 * come from the live menu, and the server prices the order again. Each app keeps the text somewhere on the device.
 */
export type Cart = { restaurantId: string; restaurantName: string; lines: Record<string, number> };

export const MAX_DISH_QTY = 50;

const withLines = (cart: Cart, lines: Cart["lines"]): Cart | null => (Object.keys(lines).length ? { ...cart, lines } : null);

/** The cart kept as text, or null when it is empty, broken or from an older version. */
export function parseCart(raw: string | null): Cart | null {
  try {
    const c = raw ? (JSON.parse(raw) as Cart) : null;
    if (!c || typeof c.restaurantId !== "string" || typeof c.restaurantName !== "string" || !c.lines || typeof c.lines !== "object") return null;
    return withLines(c, Object.fromEntries(Object.entries(c.lines).filter(([, n]) => Number.isInteger(n) && n > 0).map(([id, n]) => [id, Math.min(n, MAX_DISH_QTY)])));
  } catch {
    return null;
  }
}

/** The cart after setting one dish; null once nothing is left. A dish from another restaurant starts a new cart (ask first: `cartConflicts`). */
export function setCartLine(cart: Cart | null, restaurant: { _id: string; name: string }, dishId: string, qty: number): Cart | null {
  const base = cart?.restaurantId === restaurant._id ? cart : { restaurantId: restaurant._id, restaurantName: restaurant.name, lines: {} };
  const n = Math.max(0, Math.min(MAX_DISH_QTY, Math.floor(qty)));
  const { [dishId]: _old, ...others } = base.lines;
  return withLines(base, n > 0 ? { ...base.lines, [dishId]: n } : others);
}

export const cartQty = (cart: Cart | null, restaurantId: string, dishId: string) => (cart?.restaurantId === restaurantId ? cart.lines[dishId] ?? 0 : 0);
export const cartCount = (cart: Cart | null) => (cart ? Object.values(cart.lines).reduce((a, b) => a + b, 0) : 0);
export const cartConflicts = (cart: Cart | null, restaurantId: string) => cart !== null && cart.restaurantId !== restaurantId;
