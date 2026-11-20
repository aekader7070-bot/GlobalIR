import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAllKeys: vi.fn(),
  removeMany: vi.fn(),
  removeItem: vi.fn(),
  setItem: vi.fn(),
  getItem: vi.fn(),
  deleteAsync: vi.fn(),
  readDirectoryAsync: vi.fn(),
  writeAsStringAsync: vi.fn(),
  getInfoAsync: vi.fn(),
  makeDirectoryAsync: vi.fn(),
  createDownloadResumable: vi.fn(),
}));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getAllKeys: mocks.getAllKeys,
    removeMany: mocks.removeMany,
    removeItem: mocks.removeItem,
    setItem: mocks.setItem,
    getItem: mocks.getItem,
  },
}));

vi.mock("expo-file-system/legacy", () => ({
  documentDirectory: "file:///docs/",
  cacheDirectory: "file:///cache/",
  EncodingType: { UTF8: "utf8" },
  deleteAsync: mocks.deleteAsync,
  readDirectoryAsync: mocks.readDirectoryAsync,
  writeAsStringAsync: mocks.writeAsStringAsync,
  getInfoAsync: mocks.getInfoAsync,
  makeDirectoryAsync: mocks.makeDirectoryAsync,
  createDownloadResumable: mocks.createDownloadResumable,
}));

import { clearLocalUserData } from "./storage.js";

describe("local data lifecycle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("purges cached documents, resume state, downloads and export files", async () => {
    mocks.getAllKeys.mockResolvedValue([
      "gir.doc.one",
      "gir.resume.two",
      "gir.locale",
      "gir.server",
      "other.key",
    ]);
    mocks.readDirectoryAsync.mockResolvedValue(["gir-export-2026-11-20.json", "unrelated.txt"]);
    mocks.deleteAsync.mockResolvedValue(undefined);
    mocks.removeMany.mockResolvedValue(undefined);

    await clearLocalUserData();

    expect(mocks.removeMany).toHaveBeenCalledWith(["gir.doc.one", "gir.resume.two"]);
    expect(mocks.deleteAsync).toHaveBeenCalledWith("file:///docs/gir/audio/", { idempotent: true });
    expect(mocks.deleteAsync).toHaveBeenCalledWith("file:///cache/gir-export-2026-11-20.json", {
      idempotent: true,
    });
    expect(mocks.deleteAsync).not.toHaveBeenCalledWith("file:///cache/unrelated.txt", expect.anything());
  });
});
