import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Conditionally import bundle analyzer only when needed
const bundleAnalyzer =
  process.env.ANALYZE === 'true'
    ? (await import('@next/bundle-analyzer')).default({
        enabled: true,
      })
    : config => config

/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingRoot: path.resolve(__dirname),
  // Both gates are real now: tsc --noEmit and eslint --quiet are at 0 errors
  // on the maintained surface, so builds enforce them instead of masking them.
  eslint: {
    ignoreDuringBuilds: false,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  images: {
    unoptimized: true,
  },
  // Keep heavy server SDKs available to functions WITHOUT folding their large
  // (and sometimes non-bundlable) dependency trees into the shared server bundle.
  serverExternalPackages: ['@google-cloud/bigquery', '@coinbase/cdp-sdk', '@google-cloud/kms'],
  // Disable source maps completely to avoid Next.js internal source-map module issues
  productionBrowserSourceMaps: false,
  // Docker optimization - standalone output (only for production builds)
  ...(process.env.NODE_ENV === 'production' && process.env.DOCKER_BUILD
    ? {
        output: 'standalone',
      }
    : {}),

  // Transpile packages that need special handling
  transpilePackages: [
    'form-data-encoder',
    'formdata-node',
    'galileo',
    'openai',
    'react-remove-scroll-bar',
  ],

  experimental: {
    // Vercel builds this on a 4-core / 8 GB machine. Because of the custom `webpack()` below, Next
    // turns its build worker OFF by default, so the server, edge and client compilations share one
    // process whose heap only grows: measured, it passes 8 GB mid-compile and the build is
    // SIGKILLed. In a worker each compilation runs in its own process that exits when it is done.
    // vercel.json's buildCommand also caps each process's heap at 4 GB: with a higher ceiling V8
    // lets the server compile grow to 8.1 GB before collecting, and at 4 GB it peaks near 6.4 GB total.
    // test/ops/vercel-build-memory.spec.ts holds both in place.
    webpackBuildWorker: true,
    // Trades a little build time for a lower webpack peak (Next 15+).
    webpackMemoryOptimizations: true,
    // Give the incremental development graph a bounded native-memory target.
    ...(process.env.NODE_ENV !== 'production' ? { turbopackMemoryLimit: 3 * 1024 ** 3 } : {}),
    // Note: entries match import specifiers literally — globs are not expanded.
    optimizePackageImports: ['lucide-react', 'recharts', 'react-hook-form', 'd3', '@ai-sdk/openai'],
    // Server actions configuration
    serverActions: {
      bodySizeLimit: '2mb',
    },
  },

  // Turbopack configuration (top-level since Next 15.3; experimental.turbo is
  // deprecated and its shim is removed in Next 16).
  turbopack: {
    resolveAlias: {
      // Fix react-remove-scroll module resolution issue
      'react-remove-scroll-bar/constants': 'react-remove-scroll-bar/dist/es2015/constants',
    },
  },

  async redirects() {
    return [
      {
        source: '/login',
        destination: '/auth/signin',
        permanent: true,
      },
    ]
  },

  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains',
          },
        ],
      },
    ]
  },

  // Code splitting optimization
  webpack: (config, { dev, isServer }) => {
    // Only apply webpack config when not using turbopack
    if (process.env.TURBOPACK) {
      return config
    }

    // Next already keeps an in-memory development cache. Packing the shared wallet
    // bundles into its filesystem cache makes local compilation and requests stall.
    if (dev) config.cache = false

    // The wallet SDKs make the App Router layout chunk large enough that Webpack
    // spends significant time copying its output buffers. Split the dev entries
    // while keeping the standard Next runtime and production chunking intact.
    if (dev && !isServer) {
      config.optimization.splitChunks = {
        chunks: chunk => chunk.name?.startsWith('app/'),
        maxSize: 2 * 1024 * 1024,
        cacheGroups: {
          default: false,
          defaultVendors: {
            test: /[\\/]node_modules[\\/]/,
            minChunks: 2,
            reuseExistingChunk: true,
          },
        },
      }
    }

    // Basic fallbacks for browser environment
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        net: false,
        tls: false,
        path: false,
        os: false,
      }
    }

    // Note: productionBrowserSourceMaps: false above disables client source maps
    // Server source maps are handled automatically by Next.js
    // DO NOT set config.devtool = false as it breaks Next.js internal modules

    // Configure externals for serverless functions
    if (isServer) {
      config.externals = config.externals || []

      // Externalize native modules from ChromaDB to prevent bundling issues
      // pdf-parse is optional for LangChain PDF loading
      // ws (WebSocket) is needed by chromadb and must be external
      config.externals.push({
        'onnxruntime-node': 'commonjs onnxruntime-node',
        '@chroma-core/default-embed': 'commonjs @chroma-core/default-embed',
        chromadb: 'commonjs chromadb',
        'pdf-parse': 'commonjs pdf-parse',
        'pdf-parse/lib/pdf.js/v1.10.100/build/pdf.js': 'commonjs pdf-parse',
        ws: 'commonjs ws',
      })
    }

    // Fix react-remove-scroll module resolution issue
    config.resolve.alias = {
      ...config.resolve.alias,
      'react-remove-scroll-bar/constants': 'react-remove-scroll-bar/dist/es2015/constants',
      // @privy-io/react-auth references optional Farcaster-miniapp Solana integrations
      // that aren't installed (this app uses Dynamic/EVM, not Privy's Solana path).
      // Stub them so a clean CI install doesn't hard-fail with "Module not found".
      '@farcaster/mini-app-solana': false,
    }

    // Code splitting for large libraries
    if (!dev && !isServer) {
      config.optimization.splitChunks.cacheGroups = {
        ...config.optimization.splitChunks.cacheGroups,

        // Separate chunk for heavy AI/ML libraries
        ai: {
          test: /[\\/]node_modules[\\/](@ai-sdk|@anthropic-ai|openai|galileo)[\\/]/,
          name: 'ai-vendors',
          chunks: 'all',
          priority: 10,
        },

        // Separate chunk for chart libraries
        charts: {
          test: /[\\/]node_modules[\\/](recharts|d3|victory)[\\/]/,
          name: 'chart-vendors',
          chunks: 'all',
          priority: 10,
        },

        // Separate chunk for UI libraries
        ui: {
          test: /[\\/]node_modules[\\/](@radix-ui|lucide-react|tailwindcss)[\\/]/,
          name: 'ui-vendors',
          chunks: 'all',
          priority: 5,
        },

        // Separate chunk for large utility libraries
        utils: {
          test: /[\\/]node_modules[\\/](date-fns|suncalc|@prisma)[\\/]/,
          name: 'utils-vendors',
          chunks: 'all',
          priority: 5,
        },
      }
    }

    return config
  },
}

export default bundleAnalyzer(nextConfig)
