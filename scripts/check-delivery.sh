#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "$0")" && pwd -P)"
# shellcheck source=lib.sh
source "$SCRIPT_DIR/lib.sh"

repo_path="$PWD"
feature_input=""
scope_path=""
usage() { printf '%s\n' 'Usage: check-delivery.sh --scope PATH [--repo PATH] [--feature PATH|ID]'; }
while (($# > 0)); do
  case "$1" in
    --repo) repo_path=${2:?missing value for --repo}; shift 2 ;;
    --feature) feature_input=${2:?missing value for --feature}; shift 2 ;;
    --scope) scope_path=${2:?missing value for --scope}; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; die "unknown argument: $1" ;;
  esac
done
[[ -n "$scope_path" ]] || { usage >&2; die '--scope is required'; }
repo_path="$(resolve_repo "$repo_path")"
config="$(repo_config "$repo_path")"
feature_root="$(yaml_scalar "$config" documents.feature-root)"
current_branch="$(git -C "$repo_path" branch --show-current)"
[[ -n "$current_branch" ]] || die 'the current worktree is detached'
if [[ -n "$feature_input" && -d "$feature_input" ]]; then
  feature_dir="$(cd -- "$feature_input" && pwd -P)"
elif [[ -n "$feature_input" ]]; then
  feature_dir="$repo_path/$feature_root/$feature_input"
else
  feature_dir="$repo_path/$feature_root/${current_branch#*/}"
fi
manifest="$feature_dir/feature.yaml"
[[ -f "$manifest" ]] || die "missing Feature manifest: $manifest"
[[ -f "$scope_path" && ! -L "$scope_path" ]] || die "delivery scope must be a regular non-symbolic file: $scope_path"
scope_path="$(cd -- "$(dirname -- "$scope_path")" && pwd -P)/$(basename -- "$scope_path")"
path_is_within "$scope_path" "$feature_dir" || die 'delivery scope must be versioned inside the Feature directory'
[[ "$(basename -- "$scope_path")" == DELIVERY_SCOPE.json ]] || die 'delivery scope must be named DELIVERY_SCOPE.json'
[[ ! "$scope_path" =~ (^|/)\.env($|\.) ]] || die 'delivery scope cannot use a secret-file path'
scope_schema_errors="$(schema_validation_errors "$(clowder_root)/schemas/delivery-scope.schema.json" "$scope_path")"
[[ -z "$scope_schema_errors" ]] || die "delivery scope schema validation failed: $scope_schema_errors"
tracker_id="$(yaml_scalar "$manifest" feature.tracker-id)"
reviewed_head="$(yaml_scalar "$manifest" feature.head-revision)"
current_head="$(git -C "$repo_path" rev-parse HEAD)"
pull_request="$(yaml_scalar "$manifest" feature.pull-request 2>/dev/null || true)"
merge_status="$(yaml_scalar "$manifest" approvals.merge.status 2>/dev/null || true)"
merge_head="$(yaml_scalar "$manifest" approvals.merge.head 2>/dev/null || true)"
merge_scope_digest="$(yaml_scalar "$manifest" approvals.merge.scope-digest 2>/dev/null || true)"
merge_owner="$(yaml_scalar "$config" approvals.merge-owner 2>/dev/null || true)"
args=(--scope "$scope_path" --feature "$tracker_id" --reviewed-head "$reviewed_head" --current-head "$current_head" --pull-request "$pull_request" --merge-status "$merge_status" --merge-head "$merge_head" --merge-scope-digest "$merge_scope_digest" --merge-approved-by "$merge_owner")
[[ "$(tracker_provider "$config")" == linear ]] && args+=(--repo "$repo_path")
node "$SCRIPT_DIR/delivery-scope.mjs" "${args[@]}"
