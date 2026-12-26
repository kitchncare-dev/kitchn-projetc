#!/usr/bin/env bash
# Régénère les workflows des agents à partir de gen_agent_dev.py. La CI vérifie qu'ils sont à jour.
set -euo pipefail
cd "$(dirname "$0")/../.."

for MODE in dev fix; do
  python3 -B .github/scripts/gen_agent_dev.py ".github/workflows/agent-$MODE.yml" "$MODE"
done
python3 -B .github/scripts/gen_agent_dev.py .github/workflows/agent-ios.yml dev ios
python3 -B .github/scripts/gen_agent_dev.py .github/workflows/agent-ios-fix.yml fix ios
