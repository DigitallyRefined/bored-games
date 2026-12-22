#!/usr/bin/env bash
# Entry point for the bored-games Docker builder image.
#
# The image only contains the JDK, Node.js, the Android command-line tools and
# basic build tools. Everything expensive (Android SDK/NDK/CMake, Gradle and npm
# caches) is installed into the bind-mounted /cache directory on first use and
# reused by later runs. Mounting the same $HOME/.cache as android-ip-camera
# shares its SDK/Gradle cache between both projects.
set -euo pipefail

WORKSPACE=/workspace
CACHE_DIR="${CACHE_DIR:-/cache}"

# Keep these in sync with the Expo/React Native build requirements.
ANDROID_PLATFORM=android-36
ANDROID_BUILD_TOOLS=36.0.0
ANDROID_NDK_VERSION=27.1.12297006
ANDROID_CMAKE_VERSION=3.22.1
SDKMANAGER=/opt/cmdline-tools/bin/sdkmanager

if [ -d "$WORKSPACE" ]; then
  cd "$WORKSPACE"
else
  cd /tmp
fi

log() { printf '\n\033[1;36m== %s ==\033[0m\n' "$*"; }
warn() { printf '\033[1;33m== %s ==\033[0m\n' "$*"; }

ensure_cache() {
  mkdir -p \
    "$CACHE_DIR" \
    "$ANDROID_HOME" \
    "$GRADLE_USER_HOME" \
    "$CARGO_HOME" \
    "$RUSTUP_HOME" \
    "$ANDROID_USER_HOME" \
    "$npm_config_cache"
  if ! mountpoint -q "$CACHE_DIR"; then
    warn "$CACHE_DIR is not a mount point."
    warn "Cache everything between runs with: -v \"\$HOME/.cache\":/cache"
  fi
}

ensure_android_sdk() {
  log "Accepting Android SDK licences in ${ANDROID_HOME}"
  # sdkmanager sometimes stops reading before `yes` gets SIGPIPE; that is not a
  # failure, so keep pipefail out of this pipeline.
  set +o pipefail
  yes | "$SDKMANAGER" --sdk_root="$ANDROID_HOME" --licenses >/dev/null
  set -o pipefail

  if [ ! -d "$ANDROID_HOME/platforms/$ANDROID_PLATFORM" ] \
    || [ ! -d "$ANDROID_HOME/build-tools/$ANDROID_BUILD_TOOLS" ] \
    || [ ! -d "$ANDROID_HOME/platform-tools" ] \
    || [ ! -d "$ANDROID_HOME/ndk/$ANDROID_NDK_VERSION" ] \
    || [ ! -d "$ANDROID_HOME/cmake/$ANDROID_CMAKE_VERSION" ]; then
    log "Installing Android SDK/NDK into ${ANDROID_HOME} (first run only)"
    "$SDKMANAGER" --sdk_root="$ANDROID_HOME" --install \
      "platform-tools" \
      "platforms;$ANDROID_PLATFORM" \
      "build-tools;$ANDROID_BUILD_TOOLS" \
      "ndk;$ANDROID_NDK_VERSION" \
      "cmake;$ANDROID_CMAKE_VERSION"
  fi
}

provision() {
  ensure_cache
  ensure_android_sdk
}

usage() {
  cat <<'EOF'
Usage: bored-games-build <command> [args...]

The first build installs the Android SDK/NDK/CMake into the mounted /cache
directory. ./build-android.sh mounts $HOME/.cache there to share it with
android-ip-camera.

Commands:
  provision      Install the required Android SDK packages into /cache
  <anything>     Passed straight through, e.g. /bin/bash -lc '...'

Examples:
  bored-games-build provision
  bored-games-build ./gradlew assembleDebug
EOF
  exit 0
}

[ $# -ge 1 ] || usage

cmd="$1"
shift

case "$cmd" in
  help|--help|-h)
    usage
    ;;
  provision)
    provision
    exit 0
    ;;
  *)
    exec "$cmd" "$@"
    ;;
esac
