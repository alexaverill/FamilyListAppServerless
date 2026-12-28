#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

declare -a arr=("createEvent" "updateEvent" "createItems" "getEvent" "getEvents" "getlist" "getlists" "createUser" "getUsers" "claimitems" "unclaimItem" "deleteItem" "shareList" "publishList" "registryApi")
for item in "${arr[@]}"; do
    echo "$item"
    lambdaPath="./src/${item}"
    echo "$lambdaPath"
    pushd "$lambdaPath" >/dev/null
    npm run build
    popd >/dev/null
done
