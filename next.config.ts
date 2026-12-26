import type { NextConfig } from 'next'

// Pages are static; the server exists for /api/sync (MongoDB).
const nextConfig: NextConfig = {
  trailingSlash: true,
  experimental: {
    agentUpgrade: 'security',
  },
}

export default nextConfig
