import type { NextConfig } from 'next';
// PAGES=1 builds the browser-only version for GitHub Pages. See scripts/build-pages.sh.
const pages = process.env.PAGES === '1';
const config: NextConfig = pages
  ? { output: 'export', basePath: process.env.NEXT_PUBLIC_BASE, images: { unoptimized: true } }
  : { outputFileTracingIncludes: { '/api/**': ['./public/samples/**'] } };
export default config;
