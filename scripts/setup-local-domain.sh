#!/usr/bin/env bash
# 为墨池 Inkwell 配置本地域名 http://inkwell.dxg:3000
# 用法：
#   bash scripts/setup-local-domain.sh          # 添加 /etc/hosts 映射并刷新 DNS
#   bash scripts/setup-local-domain.sh --remove # 移除映射

set -euo pipefail

DOMAIN="inkwell.dxg"
HOSTS_FILE="/etc/hosts"
MARKER="# inkwell-local-domain"

flush_dns() {
  if [[ "$(uname -s)" == "Darwin" ]]; then
    sudo dscacheutil -flushcache 2>/dev/null || true
    sudo killall -HUP mDNSResponder 2>/dev/null || true
  fi
}

if [[ "${1:-}" == "--remove" ]]; then
  if grep -qE "[[:space:]]${DOMAIN}([[:space:]]|$)" "$HOSTS_FILE"; then
    sudo sed -i.inkwell.bak "/[[:space:]]${DOMAIN}\([[:space:]]\|$\)/d" "$HOSTS_FILE"
    flush_dns
    echo "已从 ${HOSTS_FILE} 移除 ${DOMAIN}（备份位于 ${HOSTS_FILE}.inkwell.bak）"
  else
    echo "${HOSTS_FILE} 中未找到 ${DOMAIN}"
  fi
  exit 0
fi

if grep -qE "^127\.0\.0\.1[[:space:]]+${DOMAIN}([[:space:]]|$)" "$HOSTS_FILE"; then
  echo "✓ ${DOMAIN} 已在 ${HOSTS_FILE} 中配置，跳过写入。"
else
  printf "\n127.0.0.1\t%s %s\n" "$DOMAIN" "$MARKER" | sudo tee -a "$HOSTS_FILE" >/dev/null
  echo "✓ 已写入：127.0.0.1 -> ${DOMAIN}"
fi

flush_dns

# 若开启了 macOS 系统代理（如 Clash/Surge 127.0.0.1:1082），自动将域名加入代理忽略列表
if [[ "$(uname -s)" == "Darwin" ]]; then
  while IFS= read -r svc; do
    [[ -z "$svc" || "$svc" == An* ]] && continue
    svc="${svc#\*}"
    svc="${svc# }"
    cur="$(networksetup -getproxybypassdomains "$svc" 2>/dev/null || true)"
    if [[ "$cur" == *"There aren't any bypass domains"* ]]; then
      sudo networksetup -setproxybypassdomains "$svc" localhost "127.0.0.1" "*.local" "$DOMAIN" 2>/dev/null || true
    elif [[ "$cur" != *"$DOMAIN"* ]]; then
      # shellcheck disable=SC2086
      sudo networksetup -setproxybypassdomains "$svc" $cur "$DOMAIN" 2>/dev/null || true
    fi
  done < <(networksetup -listallnetworkservices 2>/dev/null || true)
  echo "✓ 已将 ${DOMAIN} 加入 macOS 系统代理忽略列表"
fi

echo "✓ DNS 缓存已刷新，现在可直接访问：http://${DOMAIN}:3000"
echo "  提示：若代理软件开启了 TUN / Fake-IP 模式，还需在代理配置的 fake-ip-filter 中加入 ${DOMAIN}。"
