#!/usr/bin/env bash
# Vérifications de l'application iPhone, les mêmes pour un agent, la CI et un Mac. Outils d'Xcode uniquement.
#   lint    mise en forme et règles de style (swift-format)
#   test    tests unitaires (Swift Testing) de KitchnCore, sans simulateur : quelques secondes
#   build   compile l'application pour le simulateur, sans signature
#   ui      parcours dans le simulateur (XCUITest) ; captures dans build/captures/
#   format  met le code en forme
#   all     lint, test, ui
set -euo pipefail
cd "$(dirname "$0")/.."

SOURCES=(Kitchn KitchnCore/Package.swift KitchnCore/Sources KitchnCore/Tests KitchnUITests)
DEVICE="${KITCHN_SIMULATOR:-iPhone 17}"
XCODE=(-project Kitchn.xcodeproj -scheme Kitchn -derivedDataPath build/derived CODE_SIGNING_ALLOWED=NO)

# Journal complet dans build/<étape>.log ; à l'écran, les erreurs seulement (un agent paie chaque ligne lue)
run_xcodebuild() {
  local log="build/$1.log"
  shift
  mkdir -p build
  if xcodebuild "$@" > "$log" 2>&1; then
    grep -E "^\*\* |Executed [0-9]+ test" "$log" | tail -n 5 || true
  else
    grep -E "error:|failed|\*\* " "$log" | sort -u | head -n 40 || tail -n 40 "$log"
    echo "Journal complet : apps/ios/$log"
    return 1
  fi
}

lint() { xcrun swift-format lint --strict --recursive "${SOURCES[@]}" && echo "Style : rien à signaler."; }
format() { xcrun swift-format format --in-place --recursive "${SOURCES[@]}"; }
unit() { xcrun swift test --package-path KitchnCore; }
build() { run_xcodebuild build build "${XCODE[@]}" -destination "generic/platform=iOS Simulator"; }

ui() {
  local failed=0
  rm -rf build/ui.xcresult build/captures build/attachments
  run_xcodebuild ui test "${XCODE[@]}" -destination "platform=iOS Simulator,name=$DEVICE,OS=latest" \
    -parallel-testing-enabled NO -resultBundlePath build/ui.xcresult || failed=1
  captures || echo "Captures non récupérées."
  return "$failed"
}

# xcresulttool donne des noms opaques aux images : on leur rend celui du test
captures() {
  mkdir -p build/captures
  xcrun xcresulttool export attachments --path build/ui.xcresult --output-path build/attachments > /dev/null
  jq -r '.[].attachments[] | [.exportedFileName, .suggestedHumanReadableName] | @tsv' build/attachments/manifest.json |
    while IFS=$'\t' read -r file name; do
      case "$file" in
        *.png | *.jpg | *.jpeg | *.heic) cp "build/attachments/$file" "build/captures/${name%%_*}.${file##*.}" ;;
      esac
    done
  ls build/captures
}

case "${1:-}" in
  lint) lint ;;
  format) format ;;
  test) unit ;;
  build) build ;;
  ui) ui ;;
  all) lint && unit && ui ;;
  *) echo "Usage : verify.sh lint | test | build | ui | format | all" >&2; exit 2 ;;
esac
