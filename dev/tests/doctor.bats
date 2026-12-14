#!/usr/bin/env bats

# Public-interface regression tests for Doctor.

setup() {
  load test_helper
  setup_fixture_repo
}

teardown() {
  teardown_fixture_repo
}

@test "doctor validates an onboarded repository offline" {
  run "$ROOT/scripts/doctor.sh" --repo "$REPO" --offline
  [ "$status" -eq 0 ]
}

@test "doctor evaluates the complete project schema" {
  ruby -r yaml -e '
    file = ARGV.fetch(0)
    data = YAML.safe_load(File.read(file), aliases: true)
    data["git"]["remote"] = ""
    File.write(file, data.to_yaml)
  ' "$REPO/.clowder/project.yaml"

  run "$ROOT/scripts/doctor.sh" --repo "$REPO" --offline --json

  [ "$status" -ne 0 ]
  [[ "$output" == *'project schema: $.git.remote'* ]]
  [[ "$output" == *'must NOT have fewer than 1 characters'* ]]
}

@test "doctor and installer reject unsupported receipt publication runtimes" {
  mkdir -p "$FIXTURE_ROOT/bin"
  actual_python="$(command -v python3)"
  cat > "$FIXTURE_ROOT/bin/python3" <<EOF
#!/usr/bin/env bash
if [[ "\${2:-}" == --check ]]; then
  exit 1
fi
exec "$actual_python" "\$@"
EOF
  chmod +x "$FIXTURE_ROOT/bin/python3"
  run env PATH="$FIXTURE_ROOT/bin:$PATH" "$ROOT/scripts/doctor.sh" --repo "$REPO" --offline --json
  [ "$status" -ne 0 ]
  [[ "$output" == *'receipt publication requires Python 3.11+'* ]]
  run env PATH="$FIXTURE_ROOT/bin:$PATH" "$ROOT/scripts/install.sh" --codex-home "$FIXTURE_ROOT/codex"
  [ "$status" -ne 0 ]
  [ ! -e "$FIXTURE_ROOT/codex" ]
}
