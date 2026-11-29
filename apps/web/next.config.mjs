/** @type {import('next').NextConfig} */
const nextConfig = {
  // Outputs to dist/ instead of .next/ so the existing .gitlab-ci.yml
  // (artifacts: paths: [dist/]) keeps working unchanged after this migration.
  distDir: 'dist',

  // Self-contained server bundle (dist/standalone) that the Dockerfile's runner stage copies.
  output: 'standalone',

  // Don't auto-generate AGENTS.md / CLAUDE.md on every `next dev` / `next build`.
  agentRules: false,

  // Next would redirect /api/docs/ → /api/docs and the API's Swagger UI
  // redirects back (it needs the slash for its relative assets): a loop
  // through the local /api rewrite. On AWS the ALB sends /api/* to the API.
  skipTrailingSlashRedirect: true,

  async rewrites() {
    // Same proxy the old vite.config.ts set up: keeps the browser on one
    // origin (no CORS) and the login JWT is the same token Swagger uses.
    const apiOrigin = process.env.API_ORIGIN ?? 'http://localhost:4000';
    return [
      {
        // :path* below drops a trailing slash; Swagger UI's index needs it.
        source: '/api/docs/',
        destination: `${apiOrigin}/api/docs/`,
      },
      {
        source: '/api/:path*',
        destination: `${apiOrigin}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
