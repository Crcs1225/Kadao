// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import Link from "next/link";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AdsSettings } from "@/features/site/ads-settings";
import { setAdsChoice } from "@/lib/ads";
import { setAnalyticsChoice } from "@/lib/lead-tracking";

import { BlogAds, browser } from "./blog-ads";

const script = () => document.querySelector<HTMLScriptElement>("script[src*='adsbygoogle']");

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_BLOG_ADS", "true");
  window.history.replaceState(null, "", "/blog/bolinao-trivia");
  vi.spyOn(browser, "open").mockImplementation(() => undefined);
  vi.spyOn(browser, "reload").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  script()?.remove();
  window.localStorage.clear();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("loads no ads until the visitor allows them, and none when they decline", () => {
  render(<BlogAds />);
  expect(script()).toBeNull();
  act(() => setAdsChoice("decline"));
  expect(script()).toBeNull();
  act(() => setAdsChoice("allow"));
  expect(script()?.src).toContain("client=ca-pub-1374087219429516");
});

it("loads and asks nothing while the switch is off, even after an earlier yes", () => {
  vi.stubEnv("NEXT_PUBLIC_BLOG_ADS", "false");
  setAnalyticsChoice("decline");
  setAdsChoice("allow");
  const { container } = render(<><BlogAds /><AdsSettings /></>);
  expect(script()).toBeNull();
  expect(container.textContent).toBe("");
});

it("leaves the blog with a full page load once ads are in, but moves inside the blog as usual", () => {
  setAdsChoice("allow");
  render(<><BlogAds /><Link href="/resorts" onClick={(e) => e.preventDefault()}>Stays</Link><Link href="/blog/other" onClick={(e) => e.preventDefault()}>Other</Link></>);
  act(() => screen.getByText("Other").click());
  expect(browser.open).not.toHaveBeenCalled();
  act(() => screen.getByText("Stays").click());
  expect(browser.open).toHaveBeenCalledWith(expect.stringMatching(/\/resorts$/));
});

it("reloads when the page changes without a link, and when ads are withdrawn", () => {
  setAdsChoice("allow");
  const { unmount } = render(<BlogAds />);
  act(() => setAdsChoice("decline"));
  expect(browser.reload).toHaveBeenCalledTimes(1);
  act(() => setAdsChoice("allow"));
  window.history.replaceState(null, "", "/sign-in");
  unmount();
  expect(browser.reload).toHaveBeenCalledTimes(2);
});

it("asks about ads only after the analytics question, and once", () => {
  render(<AdsSettings banner />);
  expect(screen.queryByText("Allow ads")).toBeNull();
  act(() => setAnalyticsChoice("decline"));
  act(() => screen.getByText("Allow ads").click());
  expect(screen.queryByText("Allow ads")).toBeNull();
});
