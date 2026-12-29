# Everything here is a one-line passthrough, see package.json and src/main.ts

# Run the emulator. Ex: just start --port 8000
start *args:
    bun src/main.ts {{args}}

# Typecheck, unit tests and browser tests. No MIDI needed
test:
    bun run typecheck && bun run test && bun run test:e2e

# Test the real virtual MIDI port, needs ALSA or CoreMIDI
test-midi:
    bun run test:midi

# Lay the GUI over the product photo, to check the layout. Ex: just compare /tmp/out.png
compare *args:
    bun scripts/compare-layout.ts {{args}}
