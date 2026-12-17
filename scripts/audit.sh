#!/bin/bash
set -euo pipefail
git diff --cached --check
if git ls-files | grep -Ei '(^|/)(\.env|node_modules/|target/|config\.plist|id_rsa|\.DS_Store)|\.(p12|key|pem|dmg|db|sqlite|log)$'; then exit 1; fi
if git grep --cached -IlE '(gh[pours]_[a-zA-Z0-9]{30,}|github_pat_[a-zA-Z0-9_]{40,}|BEGIN (RSA |OPENSSH )?PRIVATE KEY|/Users/[^/]+/|AKIA[A-Z0-9]{16})' -- . ':!scripts/audit.sh'; then exit 1; fi
