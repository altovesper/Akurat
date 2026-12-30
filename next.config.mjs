/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  compress: true,
  experimental: { instrumentationHook: true },
  images: {
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 60 * 60 * 24 * 30, // 30 days
  },
  // Addresses from before the redesign. Old notifications and bookmarks still use them.
  async redirects() {
    const moved = {
      '/settings': '/profile',
      '/ujian/:id/results': '/ujian/:id',
      '/latihan/:quizId': '/latihan',
      '/teacher/questions': '/teacher/bank-soal',
      '/teacher/students': '/teacher/kelas',
      '/teacher/students/:id': '/teacher/kelas',
      '/teacher/ujian/soal': '/teacher/bank-soal',
      '/teacher/ujian/:id/recap': '/teacher/ujian/:id',
    };
    return Object.entries(moved).map(([source, destination]) => ({ source, destination, permanent: false }));
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-DNS-Prefetch-Control', value: 'on' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
      {
        // Long-term cache for static assets (Next.js immutable chunks)
        source: '/_next/static/(.*)',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      {
        // Cache SVG/image assets
        source: '/icons/(.*)',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
    ];
  },
};

export default nextConfig;
