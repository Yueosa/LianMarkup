#!/usr/bin/env bash
set -euo pipefail

fail() { printf '%s\n' "$*" >&2; exit 1; }

checkout=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
if [[ $# == 0 ]]; then
    [[ $EUID != 0 ]] || fail '请以普通用户运行 bash deploy.sh。构建完成后脚本会调用 sudo。'
    export PATH="$HOME/.cargo/bin:$PATH"
    for cmd in cargo rustup sudo; do
        command -v "$cmd" >/dev/null || fail "请先安装 $cmd。"
    done
    cd -- "$checkout"
    rustup target add wasm32-unknown-unknown
    bash "$checkout/web/build-wasm.sh"
    exec sudo bash "$checkout/deploy.sh" --dist "$checkout/web/dist"
fi

[[ $# == 2 && $1 == --dist ]] || fail '用法：bash deploy.sh；或 sudo bash deploy.sh --dist 产物目录。'
[[ $EUID == 0 ]] || fail '发布已构建的文件请用 sudo bash deploy.sh --dist 产物目录。'
dist=$2
[[ -f $dist/index.html && -f $dist/lianmarkup.wasm && -f $dist/shared/prose.css && -f $dist/vendor/codemirror/lianmarkup-cm6.esm.js && -f $dist/vendor/dompurify/purify.es.js ]] ||
    fail '构建产物不完整，请先运行 bash web/build-wasm.sh。'
for cmd in nginx certbot rsync systemctl; do
    command -v "$cmd" >/dev/null || fail "请先安装 $cmd。"
done
sites_available=/etc/nginx/sites-available
sites_enabled=/etc/nginx/sites-enabled
[[ -d $sites_available && -d $sites_enabled ]] ||
    fail '此脚本使用 Debian/Ubuntu 的 Nginx sites-available 和 sites-enabled 布局。'

read -rp '域名 [ly.yeastar.xin]：' domain
domain=${domain:-ly.yeastar.xin}
label='[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?'
[[ ${#domain} -le 253 && $domain =~ ^($label\.)+$label$ ]] || fail '请输入有效的域名。'

name="lianmarkup-$domain.conf"
available="$sites_available/$name"
enabled="$sites_enabled/$name"
destination="/var/www/lianmarkup/$domain"
cert="/etc/letsencrypt/live/$domain"
marker='# Managed by LianMarkup deploy.sh'
has_certificate=no
if [[ -r $cert/fullchain.pem && -r $cert/privkey.pem ]]; then
    has_certificate=yes
else
    read -rp 'Certbot 联系邮箱：' email
    [[ $email =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]] || fail '请输入有效的邮箱。'
fi

if [[ -e $available || -L $available ]]; then
    [[ -f $available && ! -L $available ]] || fail "配置路径不可用：$available"
    [[ $(head -n 1 "$available") == "$marker" ]] || fail "配置已存在：$available"
fi
if [[ -e $enabled || -L $enabled ]]; then
    [[ -L $enabled && $(readlink "$enabled") == "$available" ]] || fail "站点入口已存在：$enabled"
fi
printf '将发布 %s 到 https://%s，文件目录为 %s。\n' "$dist" "$domain" "$destination"
read -rp '继续？[y/N] ' confirmation
[[ $confirmation == y || $confirmation == Y ]] || exit 0

install -d -m 0755 "$destination"
rsync -rt --delete --delay-updates --chmod=D755,F644 -- "$dist/" "$destination/"

write_config() {
    local tls=$1
    printf '%s\n' "$marker"
    cat <<NGINX
server {
    listen 80;
    listen [::]:80;
    server_name $domain;
    root $destination;

    location ^~ /.well-known/acme-challenge/ {
        try_files \$uri =404;
    }
NGINX
    if [[ $tls == yes ]]; then
        cat <<NGINX
    location / { return 301 https://$domain\$request_uri; }
}
server {
    listen 443 ssl;
    listen [::]:443 ssl;
    server_name $domain;
    root $destination;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_certificate $cert/fullchain.pem;
    ssl_certificate_key $cert/privkey.pem;
NGINX
    fi
    cat <<'NGINX'
    index index.html;

    location = /lianmarkup.wasm {
        types { application/wasm wasm; }
        add_header Cache-Control "no-cache";
        try_files $uri =404;
    }

    location ^~ /vendor/ {
        add_header Cache-Control "public, max-age=31536000, immutable";
        try_files $uri =404;
    }

    location / {
        add_header Cache-Control "no-cache";
        try_files $uri $uri/ =404;
    }
}
NGINX
}

apply_config() {
    local staged backup had_link=no
    staged=$(mktemp "$sites_available/.lianmarkup.XXXXXX")
    backup=$(mktemp)
    [[ ! -f $available ]] || cp -- "$available" "$backup"
    [[ ! -L $enabled ]] || had_link=yes
    write_config "$1" > "$staged"
    chmod 0644 "$staged"
    mv -f -- "$staged" "$available"
    [[ $had_link == yes ]] || ln -s -- "$available" "$enabled"
    if ! nginx -t || ! systemctl enable --now nginx || ! systemctl reload nginx; then
        if [[ -s $backup ]]; then
            cp -- "$backup" "$available"
        else
            rm -f -- "$available"
        fi
        [[ $had_link == yes ]] || rm -f -- "$enabled"
        rm -f -- "$backup"
        fail 'Nginx 配置应用失败，已恢复原有配置文件。'
    fi
    rm -f -- "$backup"
}

if [[ $has_certificate == no ]]; then
    apply_config no
    certbot certonly --non-interactive --agree-tos --email "$email" \
        --webroot -w "$destination" --cert-name "$domain" -d "$domain" \
        --keep-until-expiring --deploy-hook 'systemctl reload nginx'
fi
apply_config yes
printf '部署完成：https://%s\n' "$domain"
