#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "$0")" && pwd -P)"
# shellcheck source=lib.sh
source "$SCRIPT_DIR/lib.sh"

repo_path="$PWD"
request_file=""
receipt_file=""
json=false
usage() { printf '%s\n' 'Usage: tracker-mutate.sh --repo PATH --request REQUEST.json --receipt RECEIPT.json [--json]'; }
while (($# > 0)); do
  case "$1" in
    --repo) repo_path=${2:?missing value for --repo}; shift 2 ;;
    --request) request_file=${2:?missing value for --request}; shift 2 ;;
    --receipt) receipt_file=${2:?missing value for --receipt}; shift 2 ;;
    --json) json=true; shift ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; die "unknown argument: $1" ;;
  esac
done
[[ -n "$request_file" && -n "$receipt_file" ]] || { usage >&2; die 'request and receipt paths are required'; }
repo_path="$(resolve_repo "$repo_path")"
config="$(repo_config "$repo_path")"
provider="$(yaml_scalar "$config" tracker.provider 2>/dev/null || printf 'jira')"
case "$provider" in
  jira)
    args=(--repo "$repo_path" --request "$request_file" --receipt "$receipt_file")
    [[ "$json" == true ]] && args+=(--json)
    exec "$SCRIPT_DIR/jira-mutate.sh" "${args[@]}"
    ;;
  linear)
    args=(--repo "$repo_path" --request "$request_file" --receipt "$receipt_file")
    [[ "$json" == true ]] && args+=(--json)
    exec "$SCRIPT_DIR/linear-mutate.sh" "${args[@]}"
    ;;
  *) die "unsupported tracker provider: $provider" ;;
esac
