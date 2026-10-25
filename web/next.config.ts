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
  images: {
    // hero images come small from the Steam CDN: no resizing needed
    unoptimized: true,
  },
};

export default nextConfig;
