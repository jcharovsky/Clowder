#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "$0")" && pwd -P)"
# shellcheck source=lib.sh
source "$SCRIPT_DIR/lib.sh"

repo_path="$PWD"
feature_input=""
output=""
require_ready=false
delivery_scope_path=""

usage() {
  cat <<'EOF'
Usage: prepare-pr.sh [--repo PATH] [--feature PATH|JIRA-123-slug] [--output PATH|-] [--require-ready] [--delivery-scope PATH]

Render the pull-request body from the Feature contract without contacting GitHub or committing.
EOF
}

while (($# > 0)); do
  case "$1" in
    --repo) repo_path=${2:?missing value for --repo}; shift 2 ;;
    --feature) feature_input=${2:?missing value for --feature}; shift 2 ;;
    --output) output=${2:?missing value for --output}; shift 2 ;;
    --require-ready) require_ready=true; shift ;;
    --delivery-scope) delivery_scope_path=${2:?missing value for --delivery-scope}; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; die "unknown argument: $1" ;;
  esac
done

repo_path="$(resolve_repo "$repo_path")"
config="$(repo_config "$repo_path")"
feature_root="$(yaml_scalar "$config" documents.feature-root)"
current_branch="$(git -C "$repo_path" branch --show-current)"
[[ -n "$current_branch" ]] || die "the current worktree is detached"

if [[ -n "$feature_input" ]]; then
  if [[ -d "$feature_input" ]]; then
    feature_dir="$(cd -- "$feature_input" && pwd -P)"
  else
    feature_dir="$repo_path/$feature_root/$feature_input"
  fi
else
  feature_dir="$repo_path/$feature_root/${current_branch#*/}"
fi

path_is_within "$feature_dir" "$repo_path/$feature_root" || die "Feature directory is outside the configured Feature root: $feature_dir"

manifest="$feature_dir/feature.yaml"
[[ -f "$manifest" ]] || die "missing Feature manifest: $manifest"
validate_yaml "$manifest" || die "invalid Feature manifest: $manifest"
[[ -f "$feature_dir/PRD.md" && -f "$feature_dir/TECHNICAL_DESIGN.md" && -f "$feature_dir/TEST_PLAN.md" ]] || die "Feature artifacts are incomplete"
manifest_delivery_scope="$(yaml_scalar "$manifest" feature.delivery-scope 2>/dev/null || true)"
if [[ -z "$delivery_scope_path" && -n "$manifest_delivery_scope" ]]; then delivery_scope_path="$feature_dir/$manifest_delivery_scope"; fi
if [[ -n "$delivery_scope_path" ]]; then
  delivery_scope_path="$(cd -- "$(dirname -- "$delivery_scope_path")" && pwd -P)/$(basename -- "$delivery_scope_path")"
  path_is_within "$delivery_scope_path" "$feature_dir" || die "delivery scope must be versioned inside the Feature directory"
  "$SCRIPT_DIR/check-delivery.sh" --repo "$repo_path" --feature "$feature_dir" --scope "$delivery_scope_path" >/dev/null || die "delivery scope validation failed"
fi

if [[ "$require_ready" == true ]]; then
  "$SCRIPT_DIR/check-feature.sh" --repo "$repo_path" --feature "$feature_dir" --gate ready-for-review >/dev/null
fi

tracker_id="$(yaml_scalar "$manifest" feature.tracker-id)"
[[ "$(yaml_scalar "$manifest" feature.tracker-provider)" == "$(tracker_provider "$config")" ]] || die "manifest tracker provider does not match configuration"
slug="$(yaml_scalar "$manifest" feature.slug)"
feature_name="$(yaml_scalar "$manifest" feature.name)"
target="${output:-$feature_dir/PULL_REQUEST.md}"
existing_body="$feature_dir/PULL_REQUEST.md"

# A role may enrich the generated body with evidence and conclusions. Preserve
# that reviewed body when it exists and is no longer a template, including when
# the caller asks for stdout. This keeps a final PR handoff reproducible instead
# of silently replacing it with a fresh placeholder template.
if [[ -f "$existing_body" ]] && ! grep -Eq 'JIRA-123|Describe the |Pending\.|None or linked files\.' "$existing_body"; then
  if [[ "$target" == "-" ]]; then
    cat "$existing_body"
    exit 0
  fi
  if [[ "$target" == "$existing_body" ]]; then
    info "preserved reviewed pull-request body: $target"
    exit 0
  fi
fi

if [[ "$target" == "-" ]]; then
  tmp_file="$(mktemp "${TMPDIR:-/tmp}/clowder-pr.XXXXXX")"
  render_template "$(clowder_root)/templates/PULL_REQUEST_TEMPLATE.md" "$tmp_file" "$tracker_id" "$slug" "$feature_name"
  cat "$tmp_file"
  rm -f -- "$tmp_file"
else
  mkdir -p "$(dirname -- "$target")"
  render_template "$(clowder_root)/templates/PULL_REQUEST_TEMPLATE.md" "$target" "$tracker_id" "$slug" "$feature_name"
  if [[ -n "$delivery_scope_path" ]]; then
    ruby -r json -e '
      file, scope_file = ARGV
      scope = JSON.parse(File.read(scope_file))
      section = "\n## Delivery Scope\n\n- Mode: #{scope.fetch("mode", "complete")}.\n- Delivery ID: #{scope.fetch("delivery-id")}.\n- Included: #{Array(scope.fetch("included")).join(", ")}.\n- Deferred: #{Array(scope.fetch("deferred")).join(", ")}.\n- Scope artifact: #{File.basename(scope_file)}.\n"
      text = File.read(file)
      text = text.sub("\n## Conclusions\n", "#{section}\n## Conclusions\n")
      File.write(file, text)
    ' "$target" "$delivery_scope_path"
  fi
  info "prepared pull-request body: $target"
fi
