import type { MetadataRoute } from "next";

/** Installable web app: same lighthouse icon as the Kadao mobile app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Kadao",
    short_name: "Kadao",
    description: "Rides, tours, stays and restaurants in Bolinao.",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#3d8bff",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
