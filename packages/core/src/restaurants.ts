import type { Centavos } from "./money";

/**
 * P2-12 restaurants and menus. Pre-orders (P2-13), refund claims (P2-14) and payouts (P2-15) build
 * on these rules; see docs/roadmap/phase-2-expand-bolinao.md.
 */

export type RestaurantStatus = "pending" | "approved" | "suspended";

export const MENU_CATEGORIES = ["Starters", "Mains", "Seafood", "Rice and noodles", "Desserts", "Drinks", "Sets"] as const;
export type MenuCategory = (typeof MENU_CATEGORIES)[number];

/** Highest menu price accepted (₱20,000): above this is almost certainly a typo. */
export const MAX_MENU_PRICE: Centavos = 2_000_000;

/** Only restaurants the admin approved are shown to tourists (TC-P2-12-01). */
export const restaurantListable = (r: { status: RestaurantStatus }) => r.status === "approved";

export interface MenuItemInput {
  name: string;
  description: string;
  category: string;
  price: Centavos;
  serves: number | null;
}

export type MenuItemProblem = "name" | "description" | "category" | "price" | "serves";

/** What is wrong with a menu item, if anything (empty list = valid). */
export function menuItemProblems(item: MenuItemInput): MenuItemProblem[] {
  const problems: MenuItemProblem[] = [];
  const name = item.name.trim();
  if (name.length < 2 || name.length > 80) problems.push("name");
  if (item.description.trim().length > 300) problems.push("description");
  if (!(MENU_CATEGORIES as readonly string[]).includes(item.category)) problems.push("category");
  if (!Number.isInteger(item.price) || item.price <= 0 || item.price > MAX_MENU_PRICE) problems.push("price");
  if (item.serves !== null && (!Number.isInteger(item.serves) || item.serves < 1 || item.serves > 30)) problems.push("serves");
  return problems;
}

/** An item can be ordered only while it is marked available at an approved restaurant (TC-P2-12-02). */
export const menuItemOrderable = (restaurant: { status: RestaurantStatus; acceptsPreorders: boolean }, item: { available: boolean }) =>
  restaurantListable(restaurant) && restaurant.acceptsPreorders && item.available;
