#!/usr/bin/env bash
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "Run this script as root on the Droplet." >&2
  exit 1
fi

if [ -z "${DEPLOY_PUBKEY:-}" ]; then
  echo "DEPLOY_PUBKEY is required (ssh-ed25519 public key for the deploy user)." >&2
  exit 1
fi

DEPLOY_USER=deploy
DEPLOY_HOME="/home/${DEPLOY_USER}"
APP_DIR=/opt/work-reports

if ! id -u "${DEPLOY_USER}" >/dev/null 2>&1; then
  useradd -m -s /bin/bash "${DEPLOY_USER}"
fi

install -d -m 700 -o "${DEPLOY_USER}" -g "${DEPLOY_USER}" "${DEPLOY_HOME}/.ssh"
touch "${DEPLOY_HOME}/.ssh/authorized_keys"
chmod 600 "${DEPLOY_HOME}/.ssh/authorized_keys"
chown "${DEPLOY_USER}:${DEPLOY_USER}" "${DEPLOY_HOME}/.ssh/authorized_keys"

if ! grep -qxF "${DEPLOY_PUBKEY}" "${DEPLOY_HOME}/.ssh/authorized_keys"; then
  printf '%s\n' "${DEPLOY_PUBKEY}" >> "${DEPLOY_HOME}/.ssh/authorized_keys"
fi

if ! command -v curl >/dev/null 2>&1; then
  apt-get update -y
  apt-get install -y curl ca-certificates
fi

if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
fi

systemctl enable --now docker
usermod -aG docker "${DEPLOY_USER}"

if systemctl list-unit-files | grep -q '^ssh\.service'; then
  systemctl enable --now ssh
fi

install -d -m 755 -o "${DEPLOY_USER}" -g "${DEPLOY_USER}" "${APP_DIR}"

echo "Droplet bootstrap complete."
echo "Deploy user: ${DEPLOY_USER}"
echo "App directory: ${APP_DIR}"
echo "Next: place the API env file at ${APP_DIR}/.env (chmod 600, owner ${DEPLOY_USER})."
