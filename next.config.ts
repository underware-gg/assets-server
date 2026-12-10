import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // On-chain token_uri builds image URLs as `.../image/?params`.
  // Serve them directly instead of a 308 redirect to `.../image?params`.
  skipTrailingSlashRedirect: true,
  async redirects() {
    return [
      {
        source: '/pistols/tokens/StarterPack.jpg',
        destination: '/pistols/tokens/packs/StarterPack.jpg',
        permanent: true,
      },
      {
        source: '/pistols/tokens/GenesisDuelists5x.png',
        destination: '/pistols/tokens/packs/GenesisDuelists5x.png',
        permanent: true,
      },
    ]
  },
};

export default nextConfig;
