import { useEffect, useRef, useState } from 'react';
import {
  Play,
  Lock,
  Maximize2,
  Minimize2,
  MonitorPlay,
  FolderOpen,
  SkipForward,
  ShieldAlert,
  ChevronRight,
  Wrench,
} from 'lucide-react';
import type { AppSettings, DramaFolder, UserProfile } from '../types/vault';
import {
  formatCountdownKm,
  getDriveFilePreviewUrl,
  getDriveFolderEmbedUrl,
} from '../lib/driveUtils';
import { PosterImage } from './PosterImage';

interface PlayerViewProps {
  folder: DramaFolder | null;
  allFolders: DramaFolder[];
  currentUser: UserProfile;
  settings: AppSettings;
  isAdmin: boolean;
  serverNowMs: number;
  onSelectFolder: (folder: DramaFolder) => void;
  onGoToPlans: () => void;
  onGoToRedeem: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function PlayerView({
  folder,
  allFolders,
  currentUser,
  settings,
  isAdmin,
  serverNowMs,
  onSelectFolder,
  onGoToPlans,
  onGoToRedeem,
  onNotify,
}: PlayerViewProps) {
  const activeFolder = folder || allFolders[0] || null;
  const [episodeIndex, setEpisodeIndex] = useState(0);
  const [sourceMode, setSourceMode] = useState<'episode' | 'folder'>('episode');
  const [folderGridMode, setFolderGridMode] = useState<'grid' | 'list'>('grid');
  const [theaterMode, setTheaterMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [autoNextPrompt, setAutoNextPrompt] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setEpisodeIndex(0);
    setAutoNextPrompt(false);
    if (activeFolder?.driveViewMode) {
      setFolderGridMode(activeFolder.driveViewMode);
    }
    if (activeFolder && activeFolder.episodes.length === 0 && activeFolder.driveFolderId) {
      setSourceMode('folder');
    } else {
      setSourceMode('episode');
    }
  }, [activeFolder?.id]);

  // Best-effort Anti-Copy / Anti-Download keyboard protection while Player is open
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (
        e.key === 'F12' ||
        (e.ctrlKey && (key === 's' || key === 'u')) ||
        (e.metaKey && (key === 's' || key === 'u')) ||
        (e.ctrlKey && e.shiftKey && (key === 'i' || key === 'j' || key === 'c')) ||
        (e.metaKey && e.altKey && (key === 'i' || key === 'j' || key === 'c'))
      ) {
        e.preventDefault();
        e.stopPropagation();
        onNotify('មុខងារនេះត្រូវបានការពារដើម្បីរក្សាសិទ្ធិវីដេអូ។', 'info');
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [onNotify]);

  useEffect(() => {
    const handleFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  if (!activeFolder) {
    return (
      <div className="bg-[#111318] border border-white/10 rounded-xl p-10 text-center space-y-3">
        <p className="text-lg font-semibold text-[#F4F1EA]">មិនទាន់មានថតរឿងសម្រាប់ទស្សនាទេ</p>
        <p className="text-sm text-[#9A9890]">សូមរង់ចាំអ្នកគ្រប់គ្រងបន្ថែមរឿងភាគថ្មីៗ។</p>
      </div>
    );
  }

  const timer = formatCountdownKm(currentUser.expiresAt, serverNowMs);
  const maintenanceLocked = settings.maintenanceMode && !isAdmin;
  const isAccessAllowed = isAdmin || (timer.active && !currentUser.banned);

  const currentEpisode = activeFolder.episodes[episodeIndex] || activeFolder.episodes[0];
  const videoEmbedUrl = currentEpisode?.driveFileId
    ? getDriveFilePreviewUrl(currentEpisode.driveFileId)
    : '';
  const folderEmbedUrl = activeFolder.driveFolderId
    ? getDriveFolderEmbedUrl(activeFolder.driveFolderId, folderGridMode)
    : '';

  const hasNextEpisode = episodeIndex < activeFolder.episodes.length - 1;

  const handleToggleFullscreen = async () => {
    if (!stageRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await stageRef.current.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      onNotify('កម្មវិធីរុករកមិនគាំទ្រ Fullscreen នៅទីនេះទេ។', 'info');
    }
  };

  const handleNextEpisode = () => {
    if (hasNextEpisode) {
      setEpisodeIndex((prev) => prev + 1);
      setSourceMode('episode');
      setAutoNextPrompt(false);
    }
  };

  const watermarkText = `${currentUser.email || currentUser.displayName} · ID:${currentUser.uid.slice(0, 8)}`;

  return (
    <div
      className={`space-y-6 select-none ${theaterMode ? 'max-w-none' : 'max-w-7xl mx-auto'}`}
      onContextMenu={(e) => {
        e.preventDefault();
        onNotify('ការចុចម៉ៅស្តាំត្រូវបានបិទនៅលើផ្ទាំងទស្សនា។', 'info');
      }}
      onDragStart={(e) => e.preventDefault()}
    >
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-xs text-[#9A9890]">
            <span>{activeFolder.genre || 'រឿងភាគ'}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{activeFolder.episodes.length} ភាគ</span>
            <span aria-hidden="true">·</span>
            <span>{isAccessAllowed ? 'បើកដំណើរការ' : 'ជាប់សោ'}</span>
          </div>
          <h2 className="text-2xl md:text-3xl font-bold text-[#F4F1EA] leading-tight">
            {activeFolder.khmerTitle || activeFolder.title}
          </h2>
          {activeFolder.englishTitle && (
            <p className="text-sm text-[#9A9890]">{activeFolder.englishTitle}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSourceMode('episode')}
            className={`min-h-[40px] px-3.5 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              sourceMode === 'episode'
                ? 'bg-[#D4A24C] text-[#090A0D]'
                : 'bg-[#111318] border border-white/10 text-[#F4F1EA] hover:bg-white/5'
            }`}
          >
            <MonitorPlay className="w-3.5 h-3.5" />
            <span>ចាក់តាមភាគ</span>
          </button>

          {activeFolder.driveFolderId && (
            <button
              type="button"
              onClick={() => setSourceMode('folder')}
              className={`min-h-[40px] px-3.5 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                sourceMode === 'folder'
                  ? 'bg-[#D4A24C] text-[#090A0D]'
                  : 'bg-[#111318] border border-white/10 text-[#F4F1EA] hover:bg-white/5'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>ថត Google Drive</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setTheaterMode((v) => !v)}
            className="min-h-[40px] px-3.5 rounded-lg bg-[#111318] border border-white/10 hover:bg-white/5 text-xs font-medium text-[#F4F1EA] whitespace-nowrap transition-colors"
          >
            {theaterMode ? 'បិទ Theater' : 'Theater Mode'}
          </button>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="min-h-[40px] px-3 rounded-lg bg-[#111318] border border-white/10 hover:bg-white/5 text-xs font-medium text-[#F4F1EA] flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">Fullscreen</span>
          </button>
        </div>
      </div>

      <div className={`grid gap-6 ${theaterMode ? 'grid-cols-1' : 'lg:grid-cols-[1fr_320px]'}`}>
        <div className="space-y-4">
          <div
            ref={stageRef}
            className="relative aspect-video w-full bg-[#050608] border border-white/10 rounded-xl overflow-hidden"
          >
            {maintenanceLocked ? (
              <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#090A0D]/95 p-6 text-center space-y-4">
                <Wrench className="w-10 h-10 text-[#D4A24C]" strokeWidth={1.5} />
                <div className="space-y-1.5 max-w-md">
                  <h3 className="text-xl font-bold text-[#F4F1EA]">ប្រព័ន្ធកំពុងថែទាំ</h3>
                  <p className="text-sm text-[#9A9890] leading-relaxed">
                    {settings.maintenanceMessage}
                  </p>
                </div>
              </div>
            ) : !isAccessAllowed ? (
              <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#090A0D]/92 p-6 text-center space-y-5">
                <PosterImage
                  src={activeFolder.thumbnailUrl}
                  alt={activeFolder.khmerTitle}
                  title={activeFolder.khmerTitle}
                  className="absolute inset-0 w-full h-full opacity-20"
                />
                <div className="relative z-10 flex flex-col items-center space-y-4 max-w-md">
                  <Lock className="w-10 h-10 text-[#D4A24C]" strokeWidth={1.5} />
                  <h3 className="text-xl font-bold text-[#F4F1EA]">
                    {currentUser.banned
                      ? 'គណនីរបស់អ្នកត្រូវបានផ្អាកបណ្ដោះអាសន្ន'
                      : 'ម៉ោងទស្សនារបស់អ្នកបានផុតកំណត់'}
                  </h3>
                  <p className="text-sm text-[#9A9890]">
                    {currentUser.banned
                      ? 'សូមទាក់ទងអ្នកគ្រប់គ្រងប្រព័ន្ធដើម្បីបើកគណនីឡើងវិញ។'
                      : 'សូមទិញកញ្ចប់តាម QR ឬកាបូបលុយ ឬបញ្ចូល Key ដើម្បីដោះសោទស្សនារឿងភាគភ្លាមៗ។'}
                  </p>
                  {!currentUser.banned && (
                    <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={onGoToPlans}
                        className="min-h-[44px] px-5 rounded-lg bg-[#D4A24C] hover:bg-[#E5B869] text-[#090A0D] text-sm font-semibold transition-colors"
                      >
                        ទិញកញ្ចប់ទស្សនា
                      </button>
                      <button
                        type="button"
                        onClick={onGoToRedeem}
                        className="min-h-[44px] px-5 rounded-lg bg-[#171A21] hover:bg-white/10 border border-white/10 text-[#F4F1EA] text-sm font-medium transition-colors"
                      >
                        បញ្ចូល Key (Paste)
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : sourceMode === 'folder' && folderEmbedUrl ? (
              <>
                <iframe
                  key={`${activeFolder.id}-${folderGridMode}`}
                  src={folderEmbedUrl}
                  title={activeFolder.khmerTitle}
                  className="w-full h-full border-0 bg-[#111318]"
                  allow="autoplay; fullscreen"
                  sandbox="allow-scripts allow-same-origin allow-presentation"
                />
                <div
                  className="absolute top-0 right-0 w-24 h-16 z-20 cursor-not-allowed bg-transparent"
                  title="ការពារការបើកតំណខាងក្រៅ"
                  onContextMenu={(e) => e.preventDefault()}
                  onClick={(e) => {
                    e.preventDefault();
                    onNotify('តំបន់ទាញយកត្រូវបានការពារ។', 'info');
                  }}
                />
              </>
            ) : videoEmbedUrl ? (
              <>
                <iframe
                  key={`${currentEpisode?.id}-${videoEmbedUrl}`}
                  src={videoEmbedUrl}
                  title={currentEpisode?.title || activeFolder.khmerTitle}
                  className="w-full h-full border-0 bg-black"
                  allow="autoplay; encrypted-media; fullscreen"
                  allowFullScreen
                />
                <div
                  className="absolute top-0 right-0 w-20 h-16 z-20 bg-gradient-to-bl from-black/70 via-black/30 to-transparent flex items-start justify-end p-2 cursor-not-allowed"
                  title="ការពារការទាញយក និងបើកតំណខាងក្រៅ"
                  onContextMenu={(e) => e.preventDefault()}
                  onClick={(e) => {
                    e.preventDefault();
                    onNotify('ការទាញយកត្រូវបានបិទសម្រាប់ការការពារមាតិកា។', 'info');
                  }}
                >
                  <ShieldAlert className="w-4 h-4 text-[#D4A24C]/80" />
                </div>
              </>
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0D0F14] p-6 text-center space-y-3">
                <PosterImage
                  src={activeFolder.thumbnailUrl}
                  alt={activeFolder.khmerTitle}
                  title={activeFolder.khmerTitle}
                  className="absolute inset-0 w-full h-full opacity-25"
                />
                <div className="relative z-10 space-y-2 max-w-md">
                  <Play className="w-10 h-10 text-[#D4A24C] mx-auto" strokeWidth={1.5} />
                  <p className="text-base font-semibold text-[#F4F1EA]">
                    ភាគនេះមិនទាន់ភ្ជាប់តំណ Google Drive ទេ
                  </p>
                  <p className="text-xs text-[#9A9890]">
                    អ្នកគ្រប់គ្រងអាចបិទភ្ជាប់តំណ Google Drive File ឬ Folder ដោយមិនចាំបាច់មាន Drive API Key ទេ។
                  </p>
                </div>
              </div>
            )}

            {isAccessAllowed && !maintenanceLocked && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
              >
                <div className="animate-watermark-drift inline-block px-2.5 py-1 rounded bg-black/25 text-[11px] font-mono text-white/40 tracking-wide whitespace-nowrap">
                  {watermarkText}
                </div>
              </div>
            )}

            {autoNextPrompt && hasNextEpisode && isAccessAllowed && (
              <div className="absolute bottom-4 right-4 z-30 bg-[#111318]/95 border border-[#D4A24C]/40 rounded-xl p-4 max-w-xs space-y-3 shadow-xl">
                <div>
                  <p className="text-xs text-[#D4A24C] font-medium">ភាគបន្ទាប់</p>
                  <p className="text-sm font-semibold text-[#F4F1EA] mt-0.5 truncate">
                    {activeFolder.episodes[episodeIndex + 1]?.title}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleNextEpisode}
                    className="flex-1 min-h-[38px] px-3 rounded-lg bg-[#D4A24C] hover:bg-[#E5B869] text-[#090A0D] text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                    <span>ចាក់ឥឡូវ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAutoNextPrompt(false)}
                    className="min-h-[38px] px-3 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-[#F4F1EA]"
                  >
                    បិទ
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#111318] border border-white/10 rounded-xl px-4 py-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#F4F1EA] truncate">
                {sourceMode === 'folder'
                  ? 'កំពុងបង្ហាញថត Google Drive'
                  : currentEpisode?.title || activeFolder.khmerTitle}
              </p>
              <p className="text-xs text-[#9A9890] mt-0.5">{activeFolder.synopsis}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {sourceMode === 'folder' && activeFolder.driveFolderId && (
                <div className="flex items-center bg-[#090A0D] border border-white/10 rounded-lg p-1 gap-1">
                  <button
                    type="button"
                    onClick={() => setFolderGridMode('grid')}
                    className={`px-2.5 py-1 text-xs rounded-md ${
                      folderGridMode === 'grid'
                        ? 'bg-[#D4A24C] text-[#090A0D] font-semibold'
                        : 'text-[#9A9890] hover:text-[#F4F1EA]'
                    }`}
                  >
                    Grid
                  </button>
                  <button
                    type="button"
                    onClick={() => setFolderGridMode('list')}
                    className={`px-2.5 py-1 text-xs rounded-md ${
                      folderGridMode === 'list'
                        ? 'bg-[#D4A24C] text-[#090A0D] font-semibold'
                        : 'text-[#9A9890] hover:text-[#F4F1EA]'
                    }`}
                  >
                    List
                  </button>
                </div>
              )}
              {hasNextEpisode && sourceMode === 'episode' && (
                <button
                  type="button"
                  onClick={() => setAutoNextPrompt(true)}
                  className="min-h-[38px] px-3.5 rounded-lg bg-[#171A21] hover:bg-white/10 border border-white/10 text-xs font-medium text-[#F4F1EA] flex items-center gap-1.5 whitespace-nowrap"
                >
                  <SkipForward className="w-3.5 h-3.5 text-[#D4A24C]" />
                  <span>ភាគបន្ទាប់</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="bg-[#111318] border border-white/10 rounded-xl p-4 space-y-3 h-fit">
          <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
            <h3 className="text-sm font-semibold text-[#F4F1EA]">បញ្ជីភាគ</h3>
            <span className="text-xs text-[#9A9890] tabular-nums">
              {activeFolder.episodes.length} ភាគ
            </span>
          </div>

          {activeFolder.episodes.length === 0 ? (
            <p className="text-xs text-[#9A9890] py-4">
              មិនមានបញ្ជីភាគដាច់ដោយឡែកទេ។ ប្រើផ្ទាំង &ldquo;ថត Google Drive&rdquo; ដើម្បីបើកវីដេអូទាំងអស់។
            </p>
          ) : (
            <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-1">
              {activeFolder.episodes.map((ep, idx) => {
                const active = sourceMode === 'episode' && idx === episodeIndex;
                return (
                  <button
                    key={ep.id}
                    type="button"
                    onClick={() => {
                      setEpisodeIndex(idx);
                      setSourceMode('episode');
                      setAutoNextPrompt(false);
                    }}
                    className={`w-full min-h-[48px] px-3 py-2.5 rounded-lg text-left flex items-center justify-between gap-2 transition-colors ${
                      active
                        ? 'bg-[#D4A24C]/15 border border-[#D4A24C]/40 text-[#F4F1EA]'
                        : 'bg-[#171A21]/60 border border-transparent hover:bg-white/5 text-[#9A9890] hover:text-[#F4F1EA]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className={`text-sm truncate ${active ? 'font-semibold text-[#F4F1EA]' : ''}`}>
                        {ep.title}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums opacity-75 mt-0.5">
                        {ep.durationLabel || 'HD Stream'}
                      </p>
                    </div>
                    <Play
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-[#D4A24C] fill-[#D4A24C]' : 'opacity-60'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="space-y-3 pt-2">
        <h3 className="text-base font-semibold text-[#F4F1EA]">ថតរឿងផ្សេងទៀត</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {allFolders
            .filter((f) => f.id !== activeFolder.id)
            .slice(0, 5)
            .map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectFolder(item)}
                className="group text-left bg-[#111318] border border-white/10 rounded-xl overflow-hidden hover:border-[#D4A24C]/50 transition-colors"
              >
                <div className="aspect-[3/4] w-full overflow-hidden bg-[#090A0D]">
                  <PosterImage
                    src={item.thumbnailUrl}
                    alt={item.khmerTitle}
                    title={item.khmerTitle}
                    className="w-full h-full group-hover:scale-[1.03] transition-transform duration-200"
                  />
                </div>
                <div className="p-3 flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-[#F4F1EA] truncate">{item.khmerTitle || item.title}</p>
                  <ChevronRight className="w-3.5 h-3.5 text-[#9A9890] shrink-0" />
                </div>
              </button>
            ))}
        </div>
      </div>
    </div>
  );
}
