#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "$0")" && pwd -P)"
# shellcheck source=lib.sh
source "$SCRIPT_DIR/lib.sh"

repo_path="$PWD"
request_file=""
receipt_file=""
json=false
preview=false
usage() { printf '%s\n' 'Usage: tracker-mutate.sh --repo PATH --request REQUEST.json --receipt RECEIPT.json [--json]'; }
while (($# > 0)); do
  case "$1" in
    --repo) repo_path=${2:?missing value for --repo}; shift 2 ;;
    --request) request_file=${2:?missing value for --request}; shift 2 ;;
    --receipt) receipt_file=${2:?missing value for --receipt}; shift 2 ;;
    --preview) preview=true; shift ;;
    --json) json=true; shift ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; die "unknown argument: $1" ;;
  esac
done
[[ -n "$request_file" ]] || { usage >&2; die 'request path is required'; }
[[ "$preview" == true || -n "$receipt_file" ]] || { usage >&2; die 'receipt path is required unless previewing'; }
repo_path="$(resolve_repo "$repo_path")"
config="$(repo_config "$repo_path")"
provider="$(tracker_provider "$config")"
case "$provider" in
  jira)
    [[ "$preview" != true ]] || die '--preview is available only for Linear content requests'
    args=(--repo "$repo_path" --request "$request_file")
    [[ -n "$receipt_file" ]] && args+=(--receipt "$receipt_file")
    [[ "$json" == true ]] && args+=(--json)
    [[ "$preview" == true ]] && args+=(--preview)
    exec "$SCRIPT_DIR/jira-mutate.sh" "${args[@]}"
    ;;
  linear)
    args=(--repo "$repo_path" --request "$request_file")
    [[ -n "$receipt_file" ]] && args+=(--receipt "$receipt_file")
    [[ "$json" == true ]] && args+=(--json)
    [[ "$preview" == true ]] && args+=(--preview)
    exec "$SCRIPT_DIR/linear-mutate.sh" "${args[@]}"
    ;;
  *) die "unsupported tracker provider: $provider" ;;
esac
