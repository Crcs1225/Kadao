// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";

import { guideAttribution, guideClickKey, setAnalyticsChoice } from "./lead-tracking";

afterEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, "", "/");
});

it("only stores campaign attribution and click markers after opt-in and clears them on withdrawal", () => {
  window.history.replaceState(null, "", "/weekend-guide?utm_source=Facebook&utm_medium=social&utm_campaign=weekend");
  expect(guideAttribution()).toBeUndefined();
  expect(guideClickKey("rides")).toBeNull();
  expect(window.localStorage.length).toBe(0);

  setAnalyticsChoice("allow");
  expect(guideAttribution()).toEqual({ source: "facebook", medium: "social", campaign: "weekend" });
  const id = window.localStorage.getItem("kadao_visitor")!;
  const [, expires] = id.split(":");
  expect(Number(expires)).toBeGreaterThan(Date.now());
  expect(Number(expires)).toBeLessThanOrEqual(Date.now() + 30 * 86_400_000);
  expect(guideClickKey("rides")).toBeTypeOf("function");
  expect(guideClickKey("rides")).toBeNull();

  window.localStorage.setItem("restaurant-cart", "kept");
  setAnalyticsChoice("decline");
  expect(guideAttribution()).toBeUndefined();
  expect(guideClickKey("rides")).toBeNull();
  expect(window.localStorage.getItem("kadao_visitor")).toBeNull();
  expect(window.localStorage.getItem("kadao_source")).toBeNull();
  expect(window.localStorage.getItem("kadao_seen:guide:rides")).toBeNull();
  expect(window.localStorage.getItem("restaurant-cart")).toBe("kept");
});
