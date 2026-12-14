#!/usr/bin/env bats

load test_helper

setup() {
  ROOT="$(cd -- "$BATS_TEST_DIRNAME/../.." && pwd -P)"
  FIXTURE_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/clowder-linear-bats.XXXXXX")"
}

teardown() {
  rm -rf -- "$FIXTURE_ROOT"
}

@test "Linear onboarding creates a provider-neutral project configuration" {
  repo="$FIXTURE_ROOT/linear-repo"
  mkdir -p "$repo"
  git -C "$repo" init -b main >/dev/null
  run "$ROOT/scripts/onboard.sh" --repo "$repo" --name "Linear Fixture" --provider linear --linear-project "Fixture Project" --linear-team JCH
  [ "$status" -eq 0 ]
  run ruby -r yaml -e 'data = YAML.safe_load(File.read(ARGV.fetch(0)), aliases: true); puts [data.dig("tracker", "provider"), data.dig("linear", "project"), data.dig("linear", "team")].join("|")' "$repo/.clowder/project.yaml"
  [ "$status" -eq 0 ]
  [ "$output" = "linear|Fixture Project|JCH" ]
}

@test "Linear offline doctor validates configuration without MCP access" {
  repo="$FIXTURE_ROOT/linear-repo"
  mkdir -p "$repo"
  git -C "$repo" init -b main >/dev/null
  "$ROOT/scripts/onboard.sh" --repo "$repo" --name "Linear Fixture" --provider linear --linear-project "Fixture Project" --linear-team JCH >/dev/null
  run "$ROOT/scripts/doctor.sh" --repo "$repo" --offline --json
  [ "$status" -eq 0 ]
  [ "$(jq -r '.ok' <<<"$output")" = true ]
  [[ "$output" == *"Linear MCP authentication and project access are skipped in offline mode"* ]]
}

@test "Linear MCP bridge rejects malformed requests without contacting the provider" {
  run node "$ROOT/scripts/linear-mcp.mjs" <<< '{"arguments":{}}'
  [ "$status" -ne 0 ]
  [[ "$output" == *"request must contain a valid Linear MCP tool name"* ]]
}

@test "onboarding rejects mixed provider scope arguments before creating files" {
  mkdir -p "$FIXTURE_ROOT/repo"
  git -C "$FIXTURE_ROOT/repo" init -b main >/dev/null
  run "$ROOT/scripts/onboard.sh" --repo "$FIXTURE_ROOT/repo" --provider linear --jira-project FIX --linear-project Scope --linear-team TEAM
  [ "$status" -ne 0 ]
  [[ "$output" == *"conflicts"* ]]
  [ ! -e "$FIXTURE_ROOT/repo/.clowder/project.yaml" ]
}

@test "provider-qualified Feature reference cannot cross provider configuration" {
  mkdir -p "$FIXTURE_ROOT/repo"
  git -C "$FIXTURE_ROOT/repo" init -b main >/dev/null
  "$ROOT/scripts/onboard.sh" --repo "$FIXTURE_ROOT/repo" --jira-project FIX >/dev/null
  run "$ROOT/scripts/start-feature.sh" --repo "$FIXTURE_ROOT/repo" --dry-run linear:FIX-1 outcome
  [ "$status" -ne 0 ]
  [[ "$output" == *"provider does not match"* ]]
}

@test "tracker dispatcher rejects missing or ambiguous provider before invoking ACLI" {
  mkdir -p "$FIXTURE_ROOT/repo"
  git -C "$FIXTURE_ROOT/repo" init -b main >/dev/null
  "$ROOT/scripts/onboard.sh" --repo "$FIXTURE_ROOT/repo" --jira-project FIX >/dev/null
  ruby -r yaml -e 'f=ARGV[0]; d=YAML.safe_load(File.read(f)); d.delete("tracker"); File.write(f,d.to_yaml)' "$FIXTURE_ROOT/repo/.clowder/project.yaml"
  run "$ROOT/scripts/tracker-mutate.sh" --repo "$FIXTURE_ROOT/repo" --request "$FIXTURE_ROOT/request.json" --receipt "$FIXTURE_ROOT/receipt.json"
  [ "$status" -ne 0 ]
  [[ "$output" == *"select exactly one tracker provider"* ]]
  [ ! -e "$FIXTURE_ROOT/receipt.json" ]
}
