#!/usr/bin/env bash
# Certificado TLS de desarrollo (autofirmado) para la VM CapsuleArena.
# Ejecutar en Linux Mint, desde la raíz de CapsuleArena-Server:
#
#   chmod +x scripts/generate-dev-certs.sh
#   ./scripts/generate-dev-certs.sh 192.168.1.73
#
# Unity/Windows debe confiar en nginx/certs/server.crt (o usar mkcert).
# No versionar .crt / .key (están en .gitignore).

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CERT_DIR="$ROOT/nginx/certs"
IP="${1:-192.168.1.73}"

mkdir -p "$CERT_DIR"

openssl req -x509 -nodes -days 825 -newkey rsa:2048 \
  -keyout "$CERT_DIR/server.key" \
  -out "$CERT_DIR/server.crt" \
  -subj "/CN=capsulearena-dev" \
  -addext "subjectAltName=IP:${IP},DNS:localhost"

chmod 600 "$CERT_DIR/server.key"
echo "Certificado generado en $CERT_DIR (SAN IP=${IP})"
echo "Siguiente: docker compose up -d --build"
