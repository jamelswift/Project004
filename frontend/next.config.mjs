/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || '',
  env: {
    // Fallback to Render backend URL if not set in environment
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || 'https://project004-backend2.onrender.com',
    NEXT_PUBLIC_AWS_REGION: process.env.NEXT_PUBLIC_AWS_REGION || 'ap-southeast-1',
    NEXT_PUBLIC_AWS_IOT_ENDPOINT: process.env.NEXT_PUBLIC_AWS_IOT_ENDPOINT || 'a2zdea8xl0m71-ats.iot.ap-southeast-1.amazonaws.com',
  },
  images: {
    unoptimized: true,
  },
  trailingSlash: true,
  typescript: {
    ignoreBuildErrors: true,
  },
  turbopack: { root: import.meta.dirname },
}

export default nextConfig
