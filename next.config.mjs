import webpack from "webpack";

const mode = process.env.BUILD_MODE ?? "standalone";
console.log("[Next] build mode", mode);

const disableChunk = !!process.env.DISABLE_CHUNK || mode === "export";
console.log("[Next] build with chunk: ", !disableChunk);

/** @type {import('next').NextConfig} */
const nextConfig = {
  webpack(config) {
    config.module.rules.push({
      test: /\.svg$/,
      use: ["@svgr/webpack"],
    });

    if (disableChunk) {
      config.plugins.push(
        new webpack.optimize.LimitChunkCountPlugin({ maxChunks: 1 }),
      );
    }

    config.resolve.fallback = {
      child_process: false,
    };

    return config;
  },
  output: mode,
  images: {
    unoptimized: mode === "export",
  },
  experimental: {
    forceSwcTransforms: true,
    // Load the private store SDK with Node. Webpack in Next 14.1 cannot
    // parse the native private-field checks used by its HTTP client.
    serverComponentsExternalPackages: ["@vercel/blob"],
    outputFileTracingExcludes: { "**": ["android-app/**/*"] },
  },
};

if (mode !== "export") {
  nextConfig.headers = async () => {
    return [
      {
        source: "/campus-lab/examples/lesson-pack.zip",
        headers: [
          {
            key: "Content-Disposition",
            value: `attachment; filename="lesson-pack.zip"; filename*=UTF-8''${encodeURIComponent(
              "课堂样例包.zip",
            )}`,
          },
        ],
      },
      {
        source: "/api/:path*",
        headers: [
          { key: "Cache-Control", value: "no-store" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  };

  nextConfig.rewrites = async () => {
    const ret = [
      {
        source: "/api/search",
        destination: "/api/search/deadline",
      },
      {
        source: "/google-fonts/:path*",
        destination: "https://fonts.googleapis.com/:path*",
      },
    ];

    return {
      beforeFiles: ret,
    };
  };
}

export default nextConfig;
