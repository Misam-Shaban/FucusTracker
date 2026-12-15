/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    // Load from node_modules at runtime: webpack can't resolve its dependencies' exports.
    serverComponentsExternalPackages: ['archiver'],
  },
};

export default nextConfig;
