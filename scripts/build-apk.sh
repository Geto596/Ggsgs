#!/usr/bin/env bash
set -euo pipefail

echo "1) Building production web bundle..."
npm run build

if [ ! -d "android" ]; then
  echo "2) Initializing Capacitor Android project..."
  npx --yes @capacitor/cli add android || {
    echo "Install @capacitor/core @capacitor/cli @capacitor/android locally first:"
    echo "  npm install -D @capacitor/cli && npm install @capacitor/core @capacitor/android"
    exit 1
  }
fi

echo "3) Syncing dist/ to Android project..."
npx --yes @capacitor/cli sync android

echo "4) Building Debug APK with Gradle..."
cd android
./gradlew assembleDebug
echo "APK ready at: android/app/build/outputs/apk/debug/app-debug.apk"
