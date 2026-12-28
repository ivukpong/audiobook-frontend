const withPWA = require("next-pwa")({
  dest: "public",
  register: true,
  skipWaiting: true,
  disable: process.env.NODE_ENV === "development",
  runtimeCaching: [
    {
      // Audio links expire and audio files are large, so never cache either.
      // Offline listening uses the player's own downloads instead.
      urlPattern:
        /^https?:\/\/(?:[^/]+\/api\/playback\/|res\.cloudinary\.com\/[^/]+\/video\/).*/,
      handler: "NetworkOnly",
    },
    {
      // Cache API book listings for offline browsing
      urlPattern: /^https?.+\/api\/books/,
      handler: "NetworkFirst",
      options: {
        cacheName: "api-books",
        expiration: { maxEntries: 50, maxAgeSeconds: 24 * 60 * 60 },
        networkTimeoutSeconds: 10,
      },
    },
    {
      // Cache book cover images
      urlPattern: /\.(?:png|jpg|jpeg|svg|gif|webp)$/i,
      handler: "CacheFirst",
      options: {
        cacheName: "image-cache",
        expiration: { maxEntries: 100, maxAgeSeconds: 7 * 24 * 60 * 60 },
      },
    },
    {
      // Cache static Next.js assets
      urlPattern: /^\/_next\/static\/.*/i,
      handler: "CacheFirst",
      options: {
        cacheName: "next-static",
        expiration: { maxEntries: 200, maxAgeSeconds: 30 * 24 * 60 * 60 },
      },
    },
    {
      // Network-first for all other pages (app shell)
      urlPattern: /^https?.*/,
      handler: "NetworkFirst",
      options: {
        cacheName: "app-shell",
        expiration: { maxEntries: 50, maxAgeSeconds: 24 * 60 * 60 },
        networkTimeoutSeconds: 10,
      },
    },
  ],
});

const nextConfig = withPWA({
  images: {
    domains: [
      "covers.openlibrary.org",
      "images.unsplash.com",
      "res.cloudinary.com",
    ],
    dangerouslyAllowSVG: true,
    contentDispositionType: "attachment",
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
  },
});

module.exports = nextConfig;
