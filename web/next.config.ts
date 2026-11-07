import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // minimal server with only the files it needs (docker/Dockerfile.web)
  output: "standalone",
  // development only: the dev server answers its own JavaScript just to
  // localhost. These let a phone or another computer of the local network
  // (private addresses, .local names) open it with the page working
  allowedDevOrigins: [
    "host.docker.internal",
    "*.local",
    "10.*.*.*",
    "192.168.*.*",
    ...Array.from({ length: 16 }, (_, index) => `172.${16 + index}.*.*`),
  ],
  // the Dota 2 pages lived at the root before Battlefield 6 came: the old
  // links (and search results) keep working
  redirects() {
    return [
      { source: "/meta", destination: "/dota2/meta", permanent: true },
      {
        source: "/heroes/:slug",
        destination: "/dota2/heroes/:slug",
        permanent: true,
      },
    ];
  },
  images: {
    // only the full renders of the heroes (1440 x 1440, 1.5 MB) are resized
    // here; the other images come small from the Steam CDN, as they are
    // (unoptimized in each <Image>)
    remotePatterns: [
      new URL(
        "https://cdn.cloudflare.steamstatic.com/apps/dota2/videos/dota_react/heroes/renders/**",
      ),
    ],
  },
};

export default nextConfig;
