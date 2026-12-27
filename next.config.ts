import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // better-sqlite3 为原生模块，交由 Node 运行时直接加载
  serverExternalPackages: ["better-sqlite3"],
  // 允许通过本地域名访问开发服务（避免 Next.js 15 跨源警告）
  allowedDevOrigins: ["inkwell.dxg", "inkwell.localhost", "inkwell.local", "127.0.0.1", "localhost"],
  // 本地优先：仅绑定回环地址
  devIndicators: false,
};

export default nextConfig;
