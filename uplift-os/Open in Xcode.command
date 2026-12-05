#!/bin/bash
# Makes UPLIFT-OS.xcodeproj from project.yml and opens it in Xcode.
cd "$(dirname "$0")" || exit 1

if ! command -v xcodegen >/dev/null 2>&1; then
  echo "XcodeGen isn't installed yet. Install it with Homebrew:"
  echo
  echo "    brew install xcodegen"
  echo
  echo "Then double-click this file again."
  read -n 1 -s -r -p "Press any key to close."
  exit 1
fi

if grep -q "^DEVELOPMENT_TEAM =[[:space:]]*$" Config/Signing.xcconfig; then
  echo "Tip: set DEVELOPMENT_TEAM and BUNDLE_PREFIX in Config/Signing.xcconfig to run on your own devices."
  echo
fi

xcodegen generate && open UPLIFT-OS.xcodeproj
