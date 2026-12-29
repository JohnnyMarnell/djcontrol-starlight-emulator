import { jest } from "bun:test";

// The MIDI library finds its binary through Jest, which Bun imitates only partly.
Object.assign(jest, { requireActual: require });
