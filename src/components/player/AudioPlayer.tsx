"use client";
import { useState, useRef, useEffect, useCallback } from "react";
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  Download,
  CheckCircle2,
  X,
} from "lucide-react";
import api from "@/lib/api";
import type { BookChapter } from "@/types";
import {
  getOfflineAudio,
  listOfflineChapterIds,
  saveOfflineAudio,
} from "@/lib/offlineAudio";

// Download key for a book that has no chapter list.
const WHOLE_BOOK_ID = "whole-book";

interface Props {
  bookId: string;
  title: string;
  author: string;
  coverUrl?: string;
  deviceId: string;
  chapters?: BookChapter[];
}

function formatTime(sec: number) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

export default function AudioPlayer({
  bookId,
  title,
  author,
  coverUrl,
  deviceId,
  chapters = [],
}: Props) {
  const isCloudinaryCover = coverUrl?.includes("res.cloudinary.com/");

  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [prevVolume, setPrevVolume] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [playbackRate, setPlaybackRate] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [downloadedIds, setDownloadedIds] = useState<Set<string>>(new Set());
  const [downloading, setDownloading] = useState(false);
  const [bookDownload, setBookDownload] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const downloadAbortRef = useRef<AbortController | null>(null);
  const [offlineMode, setOfflineMode] = useState(false);
  const [activeChapterOrder, setActiveChapterOrder] = useState(0);
  const playerRef = useRef<HTMLDivElement>(null);
  const urlRefreshTimer = useRef<NodeJS.Timeout>();
  const saveTimer = useRef<NodeJS.Timeout>();
  const offlineObjectUrlRef = useRef<string | null>(null);
  const chapterProgressRef = useRef<Map<number, number>>(new Map());
  // Mirrors activeChapterOrder for code that fires later (setTimeout callbacks)
  // and would otherwise close over a stale value from the render that scheduled it.
  const activeChapterOrderRef = useRef(0);
  const loadIdRef = useRef(0);
  const hasChapters = chapters.length > 0;
  const sortedChapters = hasChapters
    ? [...chapters].sort((a, b) => a.order - b.order)
    : [];
  const activeChapter = hasChapters
    ? chapters.find((chapter) => chapter.order === activeChapterOrder) ||
      chapters[0]
    : undefined;
  const activeChapterId = activeChapter?.id;
  const isDownloaded = downloadedIds.has(activeChapterId ?? WHOLE_BOOK_ID);
  const activeChapterIndex = sortedChapters.findIndex(
    (chapter) => chapter.order === activeChapterOrder,
  );
  const hasPrevChapter = activeChapterIndex > 0;
  const hasNextChapter =
    activeChapterIndex >= 0 && activeChapterIndex < sortedChapters.length - 1;

  const updateActiveChapterOrder = useCallback((order: number) => {
    activeChapterOrderRef.current = order;
    setActiveChapterOrder(order);
  }, []);

  const clearOfflineObjectUrl = useCallback(() => {
    if (offlineObjectUrlRef.current) {
      URL.revokeObjectURL(offlineObjectUrlRef.current);
      offlineObjectUrlRef.current = null;
    }
  }, []);

  const refreshDownloadedState = useCallback(async () => {
    try {
      setDownloadedIds(new Set(await listOfflineChapterIds(bookId)));
    } catch {
      setDownloadedIds(new Set());
    }
  }, [bookId]);

  const findChapter = useCallback(
    (order: number) =>
      chapters.find((chapter) => chapter.order === order) || chapters[0],
    [chapters],
  );

  // Both loaders resolve to whether the requested chapter is now loaded. If
  // another load starts first, the older one gives up so a slow response can't
  // replace the chapter picked after it.
  const loadOffline = useCallback(
    async (seekTo: number | undefined, chapterOrder: number) => {
      const loadId = ++loadIdRef.current;
      const chapter = findChapter(chapterOrder);
      const blob = await getOfflineAudio(
        bookId,
        chapter?.id ?? WHOLE_BOOK_ID,
      ).catch(() => null);

      const audio = audioRef.current;
      if (!blob || !audio || loadId !== loadIdRef.current) return false;

      setError("");
      setOfflineMode(true);
      clearTimeout(urlRefreshTimer.current);
      clearOfflineObjectUrl();

      const objectUrl = URL.createObjectURL(blob);
      offlineObjectUrlRef.current = objectUrl;
      const wasPlaying = !audio.paused;

      audio.src = objectUrl;
      audio.load();
      if (seekTo !== undefined) audio.currentTime = seekTo;
      updateActiveChapterOrder(chapter?.order ?? 0);
      if (wasPlaying) await audio.play().catch(() => undefined);

      setLoading(false);
      return true;
    },
    [bookId, clearOfflineObjectUrl, findChapter, updateActiveChapterOrder],
  );

  const loadStream = useCallback(
    async (seekTo: number | undefined, chapterOrder: number) => {
      const loadId = ++loadIdRef.current;
      try {
        setLoading(true);
        const chapter = findChapter(chapterOrder);
        const { data } = await api.get(`/playback/stream/${bookId}`, {
          headers: { "x-device-id": deviceId },
          params: chapter?.id ? { chapterId: chapter.id } : undefined,
        });
        const audio = audioRef.current;
        if (!audio || loadId !== loadIdRef.current) return false;
        const wasPlaying = !audio.paused;
        setError("");
        setOfflineMode(false);
        clearOfflineObjectUrl();
        audio.src = data.url;
        audio.load();
        if (seekTo !== undefined) audio.currentTime = seekTo;
        updateActiveChapterOrder(chapter?.order ?? 0);
        if (wasPlaying) await audio.play().catch(() => undefined);
        if (loadId !== loadIdRef.current) return false;
        setLoading(false);
        // Refresh signed URL every 100s (before 120s TTL expires). Read the
        // chapter from the ref (always current) rather than closing over
        // whichever chapter was active when this refresh was scheduled.
        clearTimeout(urlRefreshTimer.current);
        urlRefreshTimer.current = setTimeout(
          () => loadStream(audioRef.current?.currentTime, activeChapterOrderRef.current),
          100_000,
        );
        return true;
      } catch (e: any) {
        if (loadId !== loadIdRef.current) return false;
        setError(
          e?.response?.data?.message ||
            "Could not load this chapter. Check your internet connection and try again.",
        );
        setLoading(false);
        return false;
      }
    },
    [
      bookId,
      deviceId,
      clearOfflineObjectUrl,
      findChapter,
      updateActiveChapterOrder,
    ],
  );

  const loadChapter = useCallback(
    async (seekTo: number | undefined, chapterOrder: number) => {
      const expected = loadIdRef.current + 1;
      if (await loadOffline(seekTo, chapterOrder)) return true;
      // Superseded while checking for a download.
      if (loadIdRef.current !== expected) return false;
      return loadStream(seekTo, chapterOrder);
    },
    [loadOffline, loadStream],
  );

  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      await refreshDownloadedState();

      let savedProgress = 0;
      let savedChapterOrder = 0;
      let savedChapterProgress = 0;
      try {
        const { data } = await api.get(`/playback/progress/${bookId}`, {
          headers: { "x-device-id": deviceId },
        });
        savedProgress = data.progressSec || 0;
        savedChapterOrder = data.chapterOrder || 0;
        savedChapterProgress = data.chapterProgressSec || 0;
      } catch {
        savedProgress = 0;
        savedChapterOrder = 0;
        savedChapterProgress = 0;
      }

      if (cancelled) return;

      const initialSeek = hasChapters ? savedChapterProgress : savedProgress;
      if (hasChapters) {
        chapterProgressRef.current.set(savedChapterOrder, savedChapterProgress);
      }
      await loadChapter(initialSeek, savedChapterOrder);
    };

    init();

    return () => {
      cancelled = true;
      loadIdRef.current++;
      clearTimeout(urlRefreshTimer.current);
      clearTimeout(saveTimer.current);
      clearOfflineObjectUrl();
    };
  }, [
    bookId,
    deviceId,
    loadChapter,
    refreshDownloadedState,
    clearOfflineObjectUrl,
    hasChapters,
  ]);

  useEffect(() => () => downloadAbortRef.current?.abort(), [bookId]);

  const downloadChapters = async (chapterIds: (string | undefined)[]) => {
    const controller = new AbortController();
    downloadAbortRef.current = controller;
    setDownloading(true);
    setError("");
    try {
      // One at a time: chapters are large and phones have limited memory.
      for (const chapterId of chapterIds) {
        const { data } = await api.get(`/playback/download/${bookId}`, {
          headers: { "x-device-id": deviceId },
          params: chapterId ? { chapterId } : undefined,
          responseType: "blob",
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        await saveOfflineAudio(bookId, chapterId ?? WHOLE_BOOK_ID, data);
        await refreshDownloadedState();
        setBookDownload(
          (d) => d && { ...d, current: Math.min(d.current + 1, d.total) },
        );
      }
    } catch (e: any) {
      if (controller.signal.aborted) return;
      setError(
        e?.name === "QuotaExceededError"
          ? "Your device is out of storage space. Free up some space and try again."
          : chapterIds.length > 1
            ? "The download stopped. Chapters already saved are kept. Tap Download full book to continue."
            : "Failed to download for offline use",
      );
    } finally {
      if (downloadAbortRef.current === controller) {
        downloadAbortRef.current = null;
        setDownloading(false);
        setBookDownload(null);
      }
    }
  };

  const downloadForOffline = () => downloadChapters([activeChapterId]);

  const missingChapterIds = sortedChapters
    .map((chapter) => chapter.id)
    .filter((id) => !downloadedIds.has(id));

  const downloadFullBook = () => {
    const total = sortedChapters.length;
    // Counts the chapter being saved, so chapters saved earlier are included.
    setBookDownload({ current: total - missingChapterIds.length + 1, total });
    return downloadChapters(missingChapterIds);
  };

  const saveProgress = useCallback(() => {
    const t = audioRef.current?.currentTime;
    if (t && t > 0) {
      const safeTime = Math.floor(t);
      const chapterDurationSum = chapters
        .filter((chapter) => chapter.order < activeChapterOrder)
        .reduce((sum, chapter) => sum + Number(chapter.durationSec || 0), 0);
      const absoluteProgress = hasChapters
        ? chapterDurationSum + safeTime
        : safeTime;

      api
        .post(
          `/playback/progress/${bookId}`,
          {
            progressSec: absoluteProgress,
            chapterOrder: activeChapterOrder,
            chapterProgressSec: safeTime,
          },
          { headers: { "x-device-id": deviceId } },
        )
        .catch(() => {});
    }
  }, [bookId, deviceId, activeChapterOrder, chapters, hasChapters]);

  const changeChapter = async (chapterOrder: number) => {
    if (!hasChapters) return;
    // Tapping the current chapter only does something as a retry after an error.
    if (chapterOrder === activeChapterOrder && !error) return;

    const audio = audioRef.current;
    if (audio) {
      chapterProgressRef.current.set(activeChapterOrder, audio.currentTime);
    }
    saveProgress();

    // Resume where this chapter was left off, or start from the beginning
    // if it hasn't been opened yet.
    const seekTo = chapterProgressRef.current.get(chapterOrder) ?? 0;
    setCurrentTime(seekTo);
    setDuration(0);

    if (!(await loadChapter(seekTo, chapterOrder))) {
      // Still on the previous chapter, so show its position again.
      if (audio) {
        setCurrentTime(audio.currentTime);
        setDuration(audio.duration || 0);
      }
      return;
    }

    try {
      await audioRef.current?.play();
      setPlaying(true);
    } catch {
      // Autoplay may be blocked until the user interacts with the page.
    }
  };

  const goToPrevChapter = () => {
    if (hasPrevChapter) changeChapter(sortedChapters[activeChapterIndex - 1].order);
  };

  const goToNextChapter = () => {
    if (hasNextChapter) changeChapter(sortedChapters[activeChapterIndex + 1].order);
  };

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
      saveProgress();
    } else {
      await audio.play();
      setPlaying(true);
    }
  };

  const skip = (sec: number) => {
    if (audioRef.current) audioRef.current.currentTime += sec;
  };

  const seek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const t = Number(e.target.value);
    if (audioRef.current) {
      audioRef.current.currentTime = t;
      setCurrentTime(t);
    }
  };

  const toggleMute = () => {
    if (volume > 0) {
      setPrevVolume(volume);
      setVolume(0);
      if (audioRef.current) audioRef.current.volume = 0;
    } else {
      setVolume(prevVolume);
      if (audioRef.current) audioRef.current.volume = prevVolume;
    }
  };

  const handlePlaybackRateChange = (rate: number) => {
    setPlaybackRate(rate);
    if (audioRef.current) audioRef.current.playbackRate = rate;
  };

  const toggleFullscreen = () => {
    if (!fullscreen && playerRef.current?.requestFullscreen) {
      playerRef.current.requestFullscreen();
      setFullscreen(true);
    } else if (document.fullscreenElement) {
      document.exitFullscreen();
      setFullscreen(false);
    }
  };

  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) setFullscreen(false);
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () =>
      document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  const downloadLabel =
    chapters.length > 1 ? "Download chapter" : "Download";
  const pct = duration > 0 ? (currentTime / duration) * 100 : 0;

  const fullBookButton = sortedChapters.length > 1 && (
    <button
      type="button"
      onClick={
        bookDownload
          ? () => downloadAbortRef.current?.abort()
          : downloadFullBook
      }
      disabled={
        !bookDownload && (downloading || missingChapterIds.length === 0)
      }
      className={`text-xs px-3 py-1 rounded-full font-medium flex items-center gap-1 disabled:opacity-60 disabled:cursor-not-allowed ${
        fullscreen
          ? "bg-white/10 text-gray-300 hover:bg-white/20"
          : "bg-gray-100 text-gray-700 hover:bg-gray-200"
      }`}
    >
      {bookDownload ? (
        <>
          <X size={13} /> Saving {bookDownload.current} of {bookDownload.total}
          {" · "}Cancel
        </>
      ) : missingChapterIds.length === 0 ? (
        <>
          <CheckCircle2 size={13} /> Full book saved
        </>
      ) : (
        <>
          <Download size={13} /> Download full book
        </>
      )}
    </button>
  );

  const playerContent = (
    <div className="flex flex-col h-full gap-4">
      {error && (
        <div
          className={`rounded-lg p-4 text-sm border ${
            fullscreen
              ? "bg-red-900/30 border-red-700 text-red-300"
              : "bg-red-50 border-red-200 text-red-700"
          }`}
        >
          {error}
        </div>
      )}
        <>
          {/* Cover and Info Section */}
          {fullscreen ? (
            <div className="grid grid-cols-[auto_1fr] gap-4 sm:gap-6 items-start">
              <div className="w-20 h-20 sm:w-32 sm:h-32 rounded-lg bg-gradient-to-br from-purple-800/40 to-blue-800/40 flex items-center justify-center text-4xl shrink-0 overflow-hidden shadow-md">
                {isCloudinaryCover ? (
                  <img
                    src={coverUrl}
                    alt={title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  "📚"
                )}
              </div>
              <div className="flex flex-col gap-1 min-w-0">
                <h3 className="font-bold text-xl sm:text-2xl text-white truncate">
                  {title}
                </h3>
                <p className="text-base sm:text-lg text-gray-300 truncate">
                  {author}
                </p>
                <div className="flex items-center gap-2 mt-1 flex-wrap">
                  <span className="text-sm sm:text-base text-gray-400">
                    {formatTime(currentTime)} / {formatTime(duration)}
                  </span>
                  <span className="text-xs px-3 py-1 rounded-full font-medium flex items-center gap-1 bg-blue-900/40 text-blue-300">
                    {offlineMode ? "📥 Offline" : "🔒 Stream"}
                  </span>
                  <button
                    onClick={downloadForOffline}
                    disabled={downloading || isDownloaded}
                    className="text-xs px-3 py-1 rounded-full font-medium flex items-center gap-1 disabled:opacity-60 disabled:cursor-not-allowed bg-white/10 text-gray-300 hover:bg-white/20"
                  >
                    {isDownloaded ? (
                      <>
                        <CheckCircle2 size={13} /> Saved
                      </>
                    ) : (
                      <>
                        <Download size={13} />{" "}
                        {downloading && !bookDownload ? "Saving..." : downloadLabel}
                      </>
                    )}
                  </button>
                  {fullBookButton}
                </div>
                {isDownloaded && (
                  <p className="text-sm font-medium text-emerald-400">
                    {chapters.length > 1 && missingChapterIds.length > 0
                      ? "This chapter is available offline"
                      : "Available offline"}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-16 h-16 rounded-lg bg-gradient-to-br from-purple-100 to-blue-100 flex items-center justify-center text-4xl shrink-0 overflow-hidden shadow-md transition-all duration-200">
                  {isCloudinaryCover ? (
                    <img
                      src={coverUrl}
                      alt={title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    "📚"
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-bold text-lg text-gray-900 truncate">
                    {title}
                  </h3>
                  <p className="text-sm text-gray-600 truncate">{author}</p>
                  <p className="mt-1 text-xs text-gray-500">
                    {formatTime(currentTime)} / {formatTime(duration)}
                  </p>
                  {isDownloaded && (
                    <p className="mt-1 font-medium text-xs text-emerald-600">
                      {chapters.length > 1 && missingChapterIds.length > 0
                      ? "This chapter is available offline"
                      : "Available offline"}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:justify-end sm:ml-auto">
                <span className="text-xs px-3 py-1 rounded-full font-medium flex items-center gap-1 bg-blue-100 text-blue-700">
                  {offlineMode ? "📥 Offline" : "🔒 Stream"}
                </span>
                <button
                  onClick={downloadForOffline}
                  disabled={downloading || isDownloaded}
                  className="text-xs px-3 py-1 rounded-full font-medium flex items-center gap-1 disabled:opacity-60 disabled:cursor-not-allowed bg-gray-100 text-gray-700 hover:bg-gray-200"
                >
                  {isDownloaded ? (
                    <>
                      <CheckCircle2 size={13} /> Saved
                    </>
                  ) : (
                    <>
                      <Download size={13} />{" "}
                      {downloading && !bookDownload ? "Saving..." : downloadLabel}
                    </>
                  )}
                </button>
                {fullBookButton}
              </div>
            </div>
          )}

          {/* Progress Bar */}
          <div className="flex-1 flex flex-col justify-center gap-2">
            {hasChapters && (
              <div className="flex items-center gap-2 mb-2 flex-wrap">
                <span
                  className={`text-xs ${fullscreen ? "text-gray-300" : "text-gray-500"}`}
                >
                  Chapter:
                </span>
                {chapters.map((chapter) => (
                  <button
                    key={chapter.id}
                    type="button"
                    onClick={() => changeChapter(chapter.order)}
                    className={`text-xs px-2 py-1 rounded-full border transition-colors ${
                      chapter.order === activeChapterOrder
                        ? "bg-blue-600 border-blue-600 text-white"
                        : fullscreen
                          ? "border-gray-600 text-gray-300 hover:bg-white/10"
                          : "border-gray-200 text-gray-600 hover:bg-gray-50"
                    }`}
                  >
                    {chapter.title}
                    {downloadedIds.has(chapter.id) && (
                      <CheckCircle2
                        size={12}
                        className="inline ml-1 -mt-0.5"
                        aria-label="Downloaded"
                      />
                    )}
                  </button>
                ))}
              </div>
            )}
            <input
              type="range"
              min={0}
              max={duration || 100}
              value={currentTime}
              onChange={seek}
              className={`w-full rounded-full appearance-none cursor-pointer accent-blue-600 ${
                fullscreen ? "h-3" : "h-2"
              }`}
              style={{
                background: fullscreen
                  ? `linear-gradient(to right, #2563eb 0%, #2563eb ${pct}%, #4b5563 ${pct}%, #4b5563 100%)`
                  : `linear-gradient(to right, #2563eb 0%, #2563eb ${pct}%, #e5e7eb ${pct}%, #e5e7eb 100%)`,
              }}
            />
          </div>

          {/* Playback Controls */}
          <div
            className={`flex items-center justify-center ${fullscreen ? "gap-3 sm:gap-6" : "gap-2 sm:gap-3"}`}
          >
            {hasChapters && (
              <button
                onClick={goToPrevChapter}
                disabled={!hasPrevChapter}
                className={`transition-colors p-2 rounded-full disabled:opacity-30 disabled:cursor-not-allowed ${
                  fullscreen
                    ? "text-gray-300 hover:text-white hover:bg-white/10"
                    : "text-gray-600 hover:text-gray-900 hover:bg-gray-100"
                }`}
                title="Previous chapter"
              >
                <SkipBack size={fullscreen ? 24 : 18} />
              </button>
            )}
            <button
              onClick={() => skip(-15)}
              className={`transition-colors p-2 rounded-full ${
                fullscreen
                  ? "text-gray-300 hover:text-white hover:bg-white/10"
                  : "text-gray-600 hover:text-gray-900 hover:bg-gray-100"
              }`}
              title="Back 15s"
            >
              <RotateCcw size={fullscreen ? 28 : 20} />
            </button>

            <button
              onClick={togglePlay}
              disabled={loading}
              className={`bg-gradient-to-r from-blue-600 to-purple-600 text-white rounded-full flex items-center justify-center hover:shadow-lg transition-all disabled:opacity-50 ${
                fullscreen ? "w-16 h-16" : "w-12 h-12"
              }`}
            >
              {loading ? (
                <span className="animate-spin text-xl">⏳</span>
              ) : playing ? (
                <Pause size={fullscreen ? 28 : 20} />
              ) : (
                <Play size={fullscreen ? 28 : 20} className="ml-0.5" />
              )}
            </button>

            <button
              onClick={() => skip(30)}
              className={`transition-colors p-2 rounded-full ${
                fullscreen
                  ? "text-gray-300 hover:text-white hover:bg-white/10"
                  : "text-gray-600 hover:text-gray-900 hover:bg-gray-100"
              }`}
              title="Forward 30s"
            >
              <RotateCw size={fullscreen ? 28 : 20} />
            </button>
            {hasChapters && (
              <button
                onClick={goToNextChapter}
                disabled={!hasNextChapter}
                className={`transition-colors p-2 rounded-full disabled:opacity-30 disabled:cursor-not-allowed ${
                  fullscreen
                    ? "text-gray-300 hover:text-white hover:bg-white/10"
                    : "text-gray-600 hover:text-gray-900 hover:bg-gray-100"
                }`}
                title="Next chapter"
              >
                <SkipForward size={fullscreen ? 24 : 18} />
              </button>
            )}
          </div>

          {/* Volume and Playback Speed Controls */}
          <div
            className={`flex flex-wrap items-center justify-between ${fullscreen ? "gap-6" : "gap-3"}`}
          >
            {/* Volume Control */}
            <div className="order-1 flex items-center gap-2 min-w-max">
              <button
                onClick={toggleMute}
                className={`p-1 rounded transition ${
                  fullscreen
                    ? "text-gray-300 hover:text-white"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                {volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setVolume(v);
                  if (audioRef.current) audioRef.current.volume = v;
                }}
                className={`w-16 sm:w-20 h-1.5 rounded-full appearance-none cursor-pointer accent-blue-600 ${
                  fullscreen ? "bg-gray-600" : "bg-gray-200"
                }`}
              />
            </div>

            {/* Fullscreen Button */}
            <button
              onClick={toggleFullscreen}
              className={`order-2 sm:order-3 p-1 rounded transition ${
                fullscreen
                  ? "text-gray-300 hover:text-white"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              {fullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
            </button>

            {/* Playback Speed Control */}
            <div className="order-3 sm:order-2 w-full sm:w-auto flex items-center justify-center sm:justify-start gap-2">
              {[0.75, 1, 1.25, 1.5, 2].map((rate) => (
                <button
                  key={rate}
                  onClick={() => handlePlaybackRateChange(rate)}
                  className={`px-2 py-1 rounded text-xs font-medium transition-colors ${
                    playbackRate === rate
                      ? "bg-blue-600 text-white"
                      : fullscreen
                        ? "bg-white/10 text-gray-300 hover:bg-white/20"
                        : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                  }`}
                >
                  {rate}x
                </button>
              ))}
            </div>
          </div>
        </>
    </div>
  );

  return (
    <div
      ref={playerRef}
      className={`bg-white rounded-xl border border-gray-200 overflow-hidden transition-all duration-300 ${
        fullscreen
          ? "fixed inset-0 w-screen h-screen rounded-none border-0 z-50 flex flex-col justify-center p-4 sm:p-8 bg-gradient-to-br from-gray-900 via-gray-800 to-gray-900"
          : "p-5"
      }`}
    >
      <audio
        ref={audioRef}
        controlsList="nodownload noplaybackrate"
        onTimeUpdate={() => {
          setCurrentTime(audioRef.current?.currentTime ?? 0);
          clearTimeout(saveTimer.current);
          saveTimer.current = setTimeout(saveProgress, 5000);
        }}
        onLoadedMetadata={() => setDuration(audioRef.current?.duration ?? 0)}
        onEnded={() => {
          setPlaying(false);
          saveProgress();
        }}
        onContextMenu={(e) => e.preventDefault()}
      />

      {fullscreen ? (
        <div className="max-w-md mx-auto w-full text-white">
          {playerContent}
        </div>
      ) : (
        playerContent
      )}
    </div>
  );
}
