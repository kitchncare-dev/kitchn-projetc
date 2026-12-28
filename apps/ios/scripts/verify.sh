#!/usr/bin/env bash
# Vérifications de l'application iPhone, les mêmes pour un agent, la CI et un Mac. Outils d'Xcode
# uniquement ; lint et test marchent aussi sous Linux avec Swift.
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
XCODE=(-project Kitchn.xcodeproj -scheme Kitchn -derivedDataPath build/derived CODE_SIGNING_ALLOWED=NO
  COMPILER_INDEX_STORE_ENABLE=NO)

# Journal complet dans build/<étape>.log ; à l'écran, les erreurs seulement (un agent paie chaque ligne lue)
run_xcodebuild() {
  local log="build/$1.log" start=$SECONDS
  shift
  mkdir -p build
  if xcodebuild "$@" > "$log" 2>&1; then
    grep -E "^\*\* |Executed [0-9]+ test" "$log" | tail -n 5 || true
    sed -nE "s/^Test Case '-\[[^ ]+ (.+)\]' passed \(([0-9.]+) seconds\).*/  \2 s  \1/p" "$log"
    echo "Durée : $((SECONDS - start)) s."
  else
    grep -E "error:|failed|\*\* " "$log" | sort -u | head -n 40 || tail -n 40 "$log"
    echo "Journal complet : apps/ios/$log"
    return 1
  fi
}

# Sous Linux, les outils de Swift sont appelés directement
swift_tool() { if command -v xcrun > /dev/null; then xcrun "$@"; else "$@"; fi; }

lint() { swift_tool swift-format lint --strict --recursive "${SOURCES[@]}" && echo "Style : rien à signaler."; }
format() { swift_tool swift-format format --in-place --recursive "${SOURCES[@]}"; }
unit() { swift_tool swift test --package-path KitchnCore; }
build() { run_xcodebuild build build "${XCODE[@]}" -destination "generic/platform=iOS Simulator"; }

# Identifiant du simulateur demandé, sur la version d'iOS la plus récente
simulator() {
  xcrun simctl list devices available -j | jq -r --arg name "$DEVICE" '
    [.devices | to_entries[] | select(.key | contains("SimRuntime.iOS-"))
      | {version: (.key | split("iOS-")[1] | split("-") | map(tonumber)),
         id: ([.value[] | select(.name == $name) | .udid][0])}
      | select(.id)] | sort_by(.version) | last | .id // empty'
}

# Heure, réseau et batterie fixes : deux captures du même écran sont identiques
boot() {
  xcrun simctl bootstatus "$1" -b
  xcrun simctl status_bar "$1" override --time 09:41 --batteryState charged --batteryLevel 100 \
    --wifiBars 3 --cellularMode active --cellularBars 4
}

ui() {
  local failed=0 id booting="" destination="platform=iOS Simulator,name=$DEVICE,OS=latest"
  rm -rf build/ui.xcresult build/captures build/attachments
  mkdir -p build
  # Le simulateur, long à démarrer, le fait pendant la compilation
  id=$(simulator) || id=""
  if [ -n "$id" ]; then
    destination="platform=iOS Simulator,id=$id"
    boot "$id" > build/simulator.log 2>&1 &
    booting=$!
  fi
  echo "Compilation"
  run_xcodebuild compile build-for-testing "${XCODE[@]}" -destination "$destination" || return 1
  if [ -n "$booting" ]; then wait "$booting" || echo "Simulateur : démarrage laissé à Xcode."; fi
  echo "Parcours"
  run_xcodebuild ui test-without-building "${XCODE[@]}" -destination "$destination" \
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
      # Le manifeste cite parfois une image d'échec qui n'est pas exportée
      [ -f "build/attachments/$file" ] || continue
      case "$file" in
        *.png | *.jpg | *.jpeg | *.heic) cp "build/attachments/$file" "build/captures/${name%%_*}.${file##*.}" ;;
      esac
    done
  # Taille suffisante pour relire un écran, quatre fois moins de pixels à stocker et à comparer
  sips -Z 1200 build/captures/*.png > /dev/null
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
