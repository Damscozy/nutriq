#!/usr/bin/env bash
# Creates the private key that signs NutriQ's Android release builds. Run it once, then back the folder up: phones only
# accept an update signed with the same key, so a lost key means everyone has to reinstall.
set -euo pipefail

props="${NUTRIQ_ANDROID_KEY:-$HOME/.nutriq/android-release.properties}"
dir="$(dirname "$props")"
store="$dir/android-release.p12"
if [ -e "$props" ] || [ -e "$store" ]; then
  echo "A release key already exists in $dir. Nothing was changed."
  exit 0
fi

umask 077
mkdir -p "$dir"
KEY_PASSWORD="$(openssl rand -hex 24)"
export KEY_PASSWORD
keytool -genkeypair -storetype PKCS12 -keystore "$store" -alias nutriq -keyalg RSA -keysize 4096 -validity 10000 \
  -dname "CN=NutriQ" -storepass:env KEY_PASSWORD -keypass:env KEY_PASSWORD
printf 'storeFile=%s\nstorePassword=%s\nkeyAlias=nutriq\n' "$(basename "$store")" "$KEY_PASSWORD" > "$props"

echo "Created the release key in $dir. Back up both files somewhere private, such as a password manager."
echo "Its fingerprint, which Google sign-in and Android App Links ask for:"
keytool -list -v -keystore "$store" -storepass:env KEY_PASSWORD | grep -E 'SHA1:|SHA256:'
