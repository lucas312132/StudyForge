import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pages read the session cookie on every request, so plain dynamic rendering is simpler than Cache Components.
  cacheComponents: false,
  // Upload de edital via Server Action; o limite real (MAX_UPLOAD_MB) é validado no servidor.
  experimental: { serverActions: { bodySizeLimit: "25mb" } },
  serverExternalPackages: ["@electric-sql/pglite", "tesseract.js", "unpdf", "mammoth"],
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Navegadores ignoram HSTS em http (localhost); em produção força https por 2 anos.
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          // shortcut: sem script-src, porque o Next injeta scripts inline; para restringir scripts, usar nonce via proxy.
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
