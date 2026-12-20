import path from 'node:path';
import type { NextConfig } from 'next';

// The workspace root, so Turbopack and output tracing can see the shared @pala/* packages.
const workspaceRoot = path.resolve(process.cwd(), '../..');

const config: NextConfig = {
  output: 'standalone',
  reactStrictMode: true,
  poweredByHeader: false,
  // @pala/core ships TypeScript source; only its browser-safe subpaths are imported here.
  transpilePackages: ['@pala/core'],
  turbopack: { root: workspaceRoot },
  outputFileTracingRoot: workspaceRoot,
  // The landing page (public/landing.html and public/assets/) is the front door; the dashboard's
  // Tonight view lives at /tonight.
  async rewrites() {
    return { beforeFiles: [{ source: '/', destination: '/landing.html' }], afterFiles: [], fallback: [] };
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
        ],
      },
    ];
  },
};

export default config;
