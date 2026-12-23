import type { MetadataRoute } from "next";

// Added to an iPhone home screen, broke opens as its own app. Scope "/" keeps sign-in and every page in that one
// window: outside the scope, iOS opens a separate browser view.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "broke",
    short_name: "broke",
    description: "Ke mana uangmu pergi.",
    lang: "id",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#eff1ea",
    theme_color: "#eff1ea",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
