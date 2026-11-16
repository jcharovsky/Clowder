#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "$0")" && pwd -P)"
# shellcheck source=lib.sh
source "$SCRIPT_DIR/lib.sh"

repo_path="$PWD"
request_file=""
receipt_file=""
usage() { printf '%s\n' 'Usage: linear-mutate.sh --repo PATH --request REQUEST.json --receipt RECEIPT.json [--json]'; }
while (($# > 0)); do
  case "$1" in
    --repo) repo_path=${2:?missing value for --repo}; shift 2 ;;
    --request) request_file=${2:?missing value for --request}; shift 2 ;;
    --receipt) receipt_file=${2:?missing value for --receipt}; shift 2 ;;
    --json) shift ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; die "unknown argument: $1" ;;
  esac
done
[[ -n "$request_file" && -n "$receipt_file" ]] || { usage >&2; die 'request and receipt paths are required'; }
repo_path="$(resolve_repo "$repo_path")"
config="$(repo_config "$repo_path")"
[[ "$(yaml_scalar "$config" tracker.provider 2>/dev/null || true)" == linear ]] || die 'tracker.provider must be linear'
[[ -f "$request_file" && ! -L "$request_file" ]] || die "request must be a regular, non-symbolic file: $request_file"
[[ ! -e "$receipt_file" && ! -L "$receipt_file" ]] || die "receipt path already exists: $receipt_file"
if path_is_within "$request_file" "$repo_path" || path_is_within "$receipt_file" "$repo_path"; then
  die 'request and receipt paths must be outside the product repository'
fi
require_command node
node "$SCRIPT_DIR/linear-adapter.mjs" --repo "$repo_path" --request "$request_file" --receipt "$receipt_file"
