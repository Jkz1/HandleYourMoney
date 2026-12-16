const dev = process.env.NODE_ENV === "development";

/** @type {import('next').NextConfig} */
const nextConfig = dev
  ? {
      // saat `npm run dev`, teruskan /api ke backend Go
      async rewrites() {
        return [{ source: "/api/:path*", destination: `${process.env.API_URL || "http://localhost:8080"}/api/:path*` }];
      },
    }
  : {
      output: "export",
      images: { unoptimized: true },
    };

export default nextConfig;
