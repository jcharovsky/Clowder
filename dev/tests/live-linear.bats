#!/usr/bin/env bats

@test "authenticated official Linear MCP smoke test" {
  if [[ "${CLOWDER_LINEAR_LIVE:-}" != 1 ]]; then
    skip "set CLOWDER_LINEAR_LIVE=1 to run the authenticated Linear smoke test"
  fi
  run node "$BATS_TEST_DIRNAME/linear-smoke.mjs"
  [ "$status" -eq 0 ]
  [ "$(jq -r '.ok' <<<"$output")" = true ]
}

@test "full disposable native Linear charter requires explicit scope and canonical prerequisites" {
  if [[ "${CLOWDER_LINEAR_LIVE:-}" != 1 ]]; then
    skip "set CLOWDER_LINEAR_LIVE=1 plus CLOWDER_LINEAR_LIVE_REPO and CLOWDER_LINEAR_LIVE_EVIDENCE"
  fi
  run node "$BATS_TEST_DIRNAME/linear-live-charter.mjs"
  [ "$status" -eq 0 ]
  [ "$(jq -r '.ok' <<<"$output")" = true ]
}
