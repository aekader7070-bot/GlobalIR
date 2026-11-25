import { Platform } from "react-native";

/**
 * Web audio player for browsers. expo-audio does not support web,
 * so we provide a plain HTML5 Audio implementation there.
 */
export interface WebAudioPlayer {
  play(): void;
  pause(): void;
  seekTo(seconds: number): void;
  setPlaybackRate(rate: number): void;
  setActiveForLockScreen(active: boolean, metadata?: { title?: string; artist?: string }, options?: unknown): void;
  remove(): void;
  currentTime: number;
  duration: number;
  playing: boolean;
  isLoaded: boolean;
  error: string | null;
}

export function createWebAudioPlayer(uri: string): WebAudioPlayer {
  if (Platform.OS !== "web") {
    throw new Error("createWebAudioPlayer only available on web");
  }
  const audio = new Audio(uri);
  let error: string | null = null;

  const player: WebAudioPlayer = {
    play() {
      void audio.play().catch((e: Error) => {
        error = e.message;
      });
    },
    pause() {
      audio.pause();
    },
    seekTo(seconds: number) {
      if (Number.isFinite(seconds)) audio.currentTime = Math.max(0, seconds);
    },
    setPlaybackRate(rate: number) {
      audio.playbackRate = rate;
    },
    setActiveForLockScreen(_active: boolean, metadata?: { title?: string; artist?: string }, _options?: unknown): void {
      // Media Session API for lock screen metadata
      try {
        if (typeof navigator !== "undefined" && "mediaSession" in navigator && metadata) {
          const meta = metadata as { title?: string; artist?: string };
          navigator.mediaSession.metadata = new MediaMetadata({
            title: meta.title || "",
            artist: meta.artist || "",
            album: "",
          });
          navigator.mediaSession.setActionHandler("play", () => audio.play());
          navigator.mediaSession.setActionHandler("pause", () => audio.pause());
          navigator.mediaSession.setActionHandler("seekbackward", () => {
            audio.currentTime = Math.max(0, audio.currentTime - 10);
          });
          navigator.mediaSession.setActionHandler("seekforward", () => {
            audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 10);
          });
        }
      } catch {
        // Media Session API not available
      }
    },
    remove() {
      audio.pause();
      audio.src = "";
    },
    get currentTime() {
      return audio.currentTime || 0;
    },
    get duration() {
      return Number.isFinite(audio.duration) ? audio.duration : 0;
    },
    get playing() {
      return !audio.paused && !audio.ended;
    },
    get isLoaded() {
      return audio.readyState >= 1;
    },
    get error() {
      return error;
    },
  };

  audio.addEventListener("error", () => {
    error = `Audio error: ${(audio as unknown as { error?: { code?: number; message?: string } }).error?.message ?? "unknown"}`;
  });

  audio.addEventListener("loadedmetadata", () => {
    error = null;
  });

  return player;
}