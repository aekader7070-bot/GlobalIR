import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import type { DocumentDetail } from "../api";

const DOC_PREFIX = "gir.doc.";
const RESUME_PREFIX = "gir.resume.";

function audioDirectory(): string {
  return `${FileSystem.documentDirectory ?? ""}gir/audio/`;
}

export async function cacheDocument(document: DocumentDetail): Promise<void> {
  await AsyncStorage.setItem(`${DOC_PREFIX}${document.id}`, JSON.stringify(document)).catch(() => undefined);
}

export async function loadCachedDocument(id: string): Promise<DocumentDetail | null> {
  const raw = await AsyncStorage.getItem(`${DOC_PREFIX}${id}`).catch(() => null);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as DocumentDetail;
  } catch {
    return null;
  }
}

export async function ensureAudioDirectory(): Promise<void> {
  const info = await FileSystem.getInfoAsync(audioDirectory());
  if (!info.exists) await FileSystem.makeDirectoryAsync(audioDirectory(), { intermediates: true });
}

export function localAudioUri(assetId: string): string {
  return `${audioDirectory()}${assetId}.mp3`;
}

export async function isAudioDownloaded(assetId: string): Promise<boolean> {
  const info = await FileSystem.getInfoAsync(localAudioUri(assetId)).catch(() => null);
  return Boolean(info?.exists && !info.isDirectory);
}

export type DownloadProgress = (fraction: number) => void;

export async function downloadChapterAudio(
  assetId: string,
  url: string,
  headers: Record<string, string>,
  onProgress?: DownloadProgress,
): Promise<string> {
  await ensureAudioDirectory();
  const target = localAudioUri(assetId);
  if (await isAudioDownloaded(assetId)) return target;

  const saved = await AsyncStorage.getItem(`${RESUME_PREFIX}${assetId}`);
  const task = FileSystem.createDownloadResumable(
    url,
    target,
    { headers },
    (progress) => {
      if (progress.totalBytesExpectedToWrite > 0) {
        onProgress?.(progress.totalBytesWritten / progress.totalBytesExpectedToWrite);
      }
    },
    saved ?? undefined,
  );

  try {
    const result = await task.downloadAsync();
    if (!result?.uri) throw new Error("Download did not produce a file.");
    await AsyncStorage.removeItem(`${RESUME_PREFIX}${assetId}`);
    onProgress?.(1);
    return result.uri;
  } catch (error) {
    const state = await task.pauseAsync().catch(() => null);
    if (state?.resumeData) await AsyncStorage.setItem(`${RESUME_PREFIX}${assetId}`, state.resumeData);
    throw error;
  }
}

export async function writeExportFile(json: string): Promise<string> {
  const path = `${FileSystem.cacheDirectory ?? ""}gir-export-${new Date().toISOString().slice(0, 10)}.json`;
  await FileSystem.writeAsStringAsync(path, json, { encoding: FileSystem.EncodingType.UTF8 });
  return path;
}

/** Removes every local document/download artefact for the current app install. */
export async function clearLocalUserData(): Promise<void> {
  const keys = await AsyncStorage.getAllKeys().catch(() => [] as string[]);
  const userKeys = keys.filter((key) => key.startsWith(DOC_PREFIX) || key.startsWith(RESUME_PREFIX));
  if (userKeys.length > 0) await AsyncStorage.removeMany(userKeys).catch(() => undefined);
  await FileSystem.deleteAsync(audioDirectory(), { idempotent: true }).catch(() => undefined);
  await clearExportFiles();
}

/** Export JSON is sensitive; delete cached copies after the share sheet closes. */
export async function clearExportFiles(): Promise<void> {
  const cache = FileSystem.cacheDirectory;
  if (!cache) return;
  const names = await FileSystem.readDirectoryAsync(cache).catch(() => [] as string[]);
  const exports = names.filter((name) => name.startsWith("gir-export-") && name.endsWith(".json"));
  await Promise.all(
    exports.map((name) => FileSystem.deleteAsync(`${cache}${name}`, { idempotent: true }).catch(() => undefined)),
  );
}
