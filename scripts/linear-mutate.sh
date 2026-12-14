#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "$0")" && pwd -P)"
# shellcheck source=lib.sh
source "$SCRIPT_DIR/lib.sh"

repo_path="$PWD"
request_file=""
receipt_file=""
preview=false
usage() { printf '%s\n' 'Usage: linear-mutate.sh --repo PATH --request REQUEST.json --receipt RECEIPT.json [--json]'; }
while (($# > 0)); do
  case "$1" in
    --repo) repo_path=${2:?missing value for --repo}; shift 2 ;;
    --request) request_file=${2:?missing value for --request}; shift 2 ;;
    --receipt) receipt_file=${2:?missing value for --receipt}; shift 2 ;;
    --preview) preview=true; shift ;;
    --json) shift ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; die "unknown argument: $1" ;;
  esac
done
[[ -n "$request_file" ]] || { usage >&2; die 'request path is required'; }
[[ "$preview" == true || -n "$receipt_file" ]] || { usage >&2; die 'receipt path is required unless previewing'; }
repo_path="$(resolve_repo "$repo_path")"
config="$(repo_config "$repo_path")"
[[ "$(yaml_scalar "$config" tracker.provider 2>/dev/null || true)" == linear ]] || die 'tracker.provider must be linear'
[[ -f "$request_file" && ! -L "$request_file" ]] || die "request must be a regular, non-symbolic file: $request_file"
if [[ "$preview" != true ]]; then
  [[ ! -e "$receipt_file" && ! -L "$receipt_file" ]] || die "receipt path already exists: $receipt_file"
fi
if path_is_within "$request_file" "$repo_path" || [[ -n "$receipt_file" ]] && path_is_within "$receipt_file" "$repo_path"; then
  die 'request and receipt paths must be outside the product repository'
fi
require_command node
args=(--repo "$repo_path" --request "$request_file")
[[ -n "$receipt_file" ]] && args+=(--receipt "$receipt_file")
[[ "$preview" == true ]] && args+=(--preview)
node "$SCRIPT_DIR/linear-write.mjs" "${args[@]}"
