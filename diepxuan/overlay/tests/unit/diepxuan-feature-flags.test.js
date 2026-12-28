import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const originalDiepXuanEnabled = process.env.DIEPXUAN_ENABLED;
const originalDiepXuanSafeMode = process.env.DIEPXUAN_SAFE_MODE;

function restoreEnv() {
  if (originalDiepXuanEnabled === undefined) delete process.env.DIEPXUAN_ENABLED;
  else process.env.DIEPXUAN_ENABLED = originalDiepXuanEnabled;

  if (originalDiepXuanSafeMode === undefined) delete process.env.DIEPXUAN_SAFE_MODE;
  else process.env.DIEPXUAN_SAFE_MODE = originalDiepXuanSafeMode;
}

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  delete process.env.DIEPXUAN_ENABLED;
  delete process.env.DIEPXUAN_SAFE_MODE;
});

afterEach(() => {
  vi.resetModules();
  vi.restoreAllMocks();
  restoreEnv();
});

describe("DiepXuan feature flags", () => {
  it("enables DiepXuan hooks by default when DIEPXUAN_ENABLED is unset", async () => {
    const { isDiepXuanEnabled } = await import("@/diepxuan/shared/config/flags.js");
    expect(isDiepXuanEnabled()).toBe(true);
  });

  it("disables DiepXuan hooks when DIEPXUAN_ENABLED=0", async () => {
    process.env.DIEPXUAN_ENABLED = "0";

    const { isDiepXuanEnabled } = await import("@/diepxuan/shared/config/flags.js");
    expect(isDiepXuanEnabled()).toBe(false);
  });

  it("enables safe mode only when DIEPXUAN_SAFE_MODE is truthy", async () => {
    const { isDiepXuanSafeMode } = await import("@/diepxuan/shared/config/flags.js");
    expect(isDiepXuanSafeMode()).toBe(false);

    process.env.DIEPXUAN_SAFE_MODE = "1";
    expect(isDiepXuanSafeMode()).toBe(true);
  });
});
