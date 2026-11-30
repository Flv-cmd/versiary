# Release build: Versiary.exe and the NSIS installer (npm run build:installer).
# Extra arguments go to `tauri build`, e.g. npm run build:installer -- --config upgrade-test.json
#
# Rust stores source file paths inside the program (for error messages). Without remapping they would contain this
# PC's folders, e.g. C:\Users\<account>\.cargo\registry\... — so the user profile, the Cargo folder and the project
# folder are replaced with short placeholders.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$cargoHome = if ($env:CARGO_HOME) { $env:CARGO_HOME } else { Join-Path $env:USERPROFILE '.cargo' }

# When several prefixes match, rustc applies the last one, so the most specific paths go last.
$flags = @(
  "--remap-path-prefix=$env:USERPROFILE=~",
  "--remap-path-prefix=$cargoHome=cargo",
  "--remap-path-prefix=$root=versiary"
)
# CARGO_ENCODED_RUSTFLAGS (separated by 0x1F) keeps paths with spaces intact.
$env:CARGO_ENCODED_RUSTFLAGS = $flags -join [char]0x1F

Push-Location $root
try {
  & npx tauri build @args
  if ($LASTEXITCODE -ne 0) { throw "tauri build failed with code $LASTEXITCODE" }
} finally {
  Pop-Location
}
