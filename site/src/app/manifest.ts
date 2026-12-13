import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Rota",
    short_name: "Rota",
    description: "Offline shift scheduling with one verdict per claim.",
    start_url: "/app",
    display: "standalone",
    background_color: "#fff5e7",
    theme_color: "#a34c30",
    icons: [
      { src: "/brand/favicon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
