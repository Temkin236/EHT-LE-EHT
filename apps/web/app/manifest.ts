import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Ehit Le Ehit",
    short_name: "Ehit",
    description: "Privacy-first women-only online support space and multilingual safety tools.",
    start_url: "/",
    display: "standalone",
    background_color: "#F7F5F0",
    theme_color: "#5B3E6B",
    icons: [
      {
        src: "/favicon.ico",
        sizes: "any",
        type: "image/x-icon",
      },
    ],
  };
}
