import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // better-sqlite3 为原生模块，交由 Node 运行时直接加载
  serverExternalPackages: ["better-sqlite3"],
  // 本地优先：仅绑定回环地址
  devIndicators: false,
};

export default nextConfig;
