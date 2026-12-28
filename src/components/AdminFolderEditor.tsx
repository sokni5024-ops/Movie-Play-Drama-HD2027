import { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  Upload,
  Plus,
  Trash2,
  FolderOpen,
  Film,
  Loader2,
  Save,
  X,
  CheckCircle2,
} from 'lucide-react';
import type { DramaEpisode, DramaFolder } from '../types/vault';
import {
  createSafeId,
  extractDriveFileId,
  extractDriveFolderId,
  readFileAsDataUrl,
} from '../lib/driveUtils';
import { PosterImage } from './PosterImage';

interface AdminFolderEditorProps {
  initial?: DramaFolder | null;
  nextOrderIndex: number;
  onSave: (folder: DramaFolder, isNew: boolean, opts?: { silent?: boolean }) => Promise<void>;
  onCancel: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function AdminFolderEditor({
  initial,
  nextOrderIndex,
  onSave,
  onCancel,
  onNotify,
}: AdminFolderEditorProps) {
  const isNew = !initial;
  const draftKey = `kdv_folder_draft_${initial?.id || 'new'}`;

  const readDraft = () => {
    try {
      const raw = localStorage.getItem(draftKey);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  };

  const initialDraft = isNew ? readDraft() : null;

  const [khmerTitle, setKhmerTitle] = useState<string>(initial?.khmerTitle || initialDraft?.khmerTitle || '');
  const [englishTitle, setEnglishTitle] = useState<string>(initial?.englishTitle || initialDraft?.englishTitle || '');
  const [genre, setGenre] = useState<string>(initial?.genre || initialDraft?.genre || 'មនោសញ្ចេតនា');
  const [synopsis, setSynopsis] = useState<string>(initial?.synopsis || initialDraft?.synopsis || '');
  const [thumbnailUrl, setThumbnailUrl] = useState<string>(initial?.thumbnailUrl || initialDraft?.thumbnailUrl || '');
  const [thumbnailMime, setThumbnailMime] = useState('image/jpeg');
  const [driveFolderUrl, setDriveFolderUrl] = useState<string>(initial?.driveUrl || initialDraft?.driveFolderUrl || '');
  const [driveViewMode, setDriveViewMode] = useState<'grid' | 'list'>(
    initial?.driveViewMode || initialDraft?.driveViewMode || 'grid'
  );
  const [featured, setFeatured] = useState<boolean>(initial?.featured ?? initialDraft?.featured ?? false);
  const [published, setPublished] = useState<boolean>(initial?.published ?? initialDraft?.published ?? true);
  const [episodes, setEpisodes] = useState<DramaEpisode[]>(initial?.episodes || initialDraft?.episodes || []);
  const [newEpTitle, setNewEpTitle] = useState('');
  const [newEpUrl, setNewEpUrl] = useState('');
  const [aiNote, setAiNote] = useState<string>(initialDraft?.aiNote || '');
  const [aiBusy, setAiBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [autoSaveState, setAutoSaveState] = useState<'idle' | 'saving' | 'saved' | 'draft'>('idle');
  const [lastSavedAt, setLastSavedAt] = useState('');

  const detectedFolderId = extractDriveFolderId(driveFolderUrl);
  const detectedNewEpFileId = extractDriveFileId(newEpUrl);

  const buildFolderPayload = (): DramaFolder => {
    const nowMs = Date.now();
    return {
      id: initial?.id || createSafeId('folder'),
      title: khmerTitle.trim(),
      khmerTitle: khmerTitle.trim(),
      englishTitle: englishTitle.trim(),
      genre: genre.trim() || 'រឿងភាគ',
      synopsis: synopsis.trim(),
      thumbnailUrl: thumbnailUrl.trim(),
      driveUrl: driveFolderUrl.trim(),
      driveFolderId: detectedFolderId,
      driveViewMode,
      featured,
      published,
      orderIndex: initial?.orderIndex ?? nextOrderIndex,
      views: initial?.views ?? 0,
      episodes,
      createdAt: initial?.createdAt || nowMs,
      updatedAt: nowMs,
    };
  };

  const payloadSnapshot = JSON.stringify({
    khmerTitle,
    englishTitle,
    genre,
    synopsis,
    thumbnailUrl,
    driveFolderUrl,
    driveViewMode,
    featured,
    published,
    episodes,
  });

  const lastSavedRef = useRef(payloadSnapshot);
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;

  // Auto-save local draft for new folders; auto-save directly to Firestore for existing folders
  useEffect(() => {
    if (payloadSnapshot === lastSavedRef.current) return;

    const timer = setTimeout(async () => {
      if (isNew) {
        try {
          const safeThumb = thumbnailUrl.startsWith('data:') && thumbnailUrl.length > 200_000 ? '' : thumbnailUrl;
          localStorage.setItem(
            draftKey,
            JSON.stringify({
              khmerTitle,
              englishTitle,
              genre,
              synopsis,
              thumbnailUrl: safeThumb,
              driveFolderUrl,
              driveViewMode,
              featured,
              published,
              episodes,
              aiNote,
            })
          );
          setAutoSaveState('draft');
          setLastSavedAt(
            new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
          );
        } catch {
          // Ignore quota issues in restricted browsers
        }
        return;
      }

      if (!khmerTitle.trim()) return;
      setAutoSaveState('saving');
      try {
        await onSaveRef.current(buildFolderPayload(), false, { silent: true });
        lastSavedRef.current = payloadSnapshot;
        setAutoSaveState('saved');
        setLastSavedAt(
          new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
        );
      } catch {
        setAutoSaveState('idle');
      }
    }, 900);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payloadSnapshot, aiNote, isNew, draftKey]);

  const clearDraft = () => {
    try {
      localStorage.removeItem(draftKey);
    } catch {
      // Ignore storage access errors
    }
  };

  const handleThumbUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 450_000) {
      onNotify('សូមជ្រើសរូបភាព Thumbnail ទំហំតូចជាង 450KB។', 'error');
      return;
    }
    try {
      const { dataUrl, mimeType } = await readFileAsDataUrl(file);
      setThumbnailUrl(dataUrl);
      setThumbnailMime(mimeType);
    } catch {
      onNotify('មិនអាចផ្ទុករូបភាពបានទេ។', 'error');
    }
  };

  const handleGeminiAutoTitle = async () => {
    const hintText = [aiNote, driveFolderUrl, newEpTitle].filter(Boolean).join(' ').trim();
    const isDataImage = thumbnailUrl.startsWith('data:image/');

    if (!hintText && !isDataImage) {
      onNotify(
        'សូមបញ្ចូលតំណ Google Drive ឬផ្ទុករូបភាព Thumbnail ជាមុនសិន ដើម្បីឱ្យ AI វិភាគ។',
        'error'
      );
      return;
    }

    setAiBusy(true);
    try {
      const res = await fetch('/api/gemini/auto-title', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          linkText: hintText,
          imageData: isDataImage ? thumbnailUrl : '',
          imageMimeType: isDataImage ? thumbnailMime : '',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gemini API error');
      }
      if (data.khmerTitle) setKhmerTitle(data.khmerTitle);
      if (data.englishTitle) setEnglishTitle(data.englishTitle);
      if (data.genreTag) setGenre(data.genreTag);
      if (data.synopsis) setSynopsis(data.synopsis);
      onNotify('Gemini AI បានបង្កើតចំណងជើង និងប្រភេទរឿងរួចរាល់។', 'success');
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'មិនអាចហៅ Gemini AI បានទេ។',
        'error'
      );
    } finally {
      setAiBusy(false);
    }
  };

  const handleAddEpisode = () => {
    const fileId = extractDriveFileId(newEpUrl);
    const title = newEpTitle.trim() || `ភាគ ${String(episodes.length + 1).padStart(2, '0')}`;
    if (!newEpUrl.trim()) {
      onNotify('សូមបិទភ្ជាប់តំណ Google Drive វីដេអូសម្រាប់ភាគនេះ។', 'error');
      return;
    }
    if (!fileId) {
      onNotify('មិនអាចទាញយក File ID ពីតំណនេះបានទេ។ សូមពិនិត្យតំណ Google Drive។', 'error');
      return;
    }
    setEpisodes((prev) => [
      ...prev,
      {
        id: createSafeId('ep'),
        title,
        episodeNumber: prev.length + 1,
        driveFileUrl: newEpUrl.trim(),
        driveFileId: fileId,
        durationLabel: 'HD Stream',
      },
    ]);
    setNewEpTitle('');
    setNewEpUrl('');
  };

  const handleRemoveEpisode = (id: string) => {
    setEpisodes((prev) => prev.filter((e) => e.id !== id));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!khmerTitle.trim()) {
      onNotify('សូមបញ្ចូលចំណងជើងរឿងជាភាសាខ្មែរ។', 'error');
      return;
    }
    setSaving(true);
    try {
      const folder = buildFolderPayload();
      await onSave(folder, isNew, { silent: false });
      clearDraft();
      lastSavedRef.current = payloadSnapshot;
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-[#111318] border border-white/10 rounded-xl p-6 space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div className="flex items-center gap-2.5 flex-wrap">
          <FolderOpen className="w-5 h-5 text-[#D4A24C]" />
          <h3 className="text-lg font-bold text-[#F4F1EA]">
            {isNew ? 'បន្ថែមថតរឿងថ្មី (គ្មាន Drive API Key)' : 'កែប្រែថតរឿង'}
          </h3>
          {autoSaveState === 'saving' && (
            <span className="text-[11px] text-[#9A9890] flex items-center gap-1">
              <Loader2 className="w-3 h-3 animate-spin" />
              កំពុងរក្សាទុក...
            </span>
          )}
          {autoSaveState === 'saved' && (
            <span className="text-[11px] text-emerald-400 flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" />
              បានរក្សាទុកស្វ័យប្រវត្តិ {lastSavedAt}
            </span>
          )}
          {autoSaveState === 'draft' && (
            <span className="text-[11px] text-[#D4A24C] flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" />
              បានរក្សាទុកព្រាងស្វ័យប្រវត្តិ {lastSavedAt}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            if (isNew) clearDraft();
            onCancel();
          }}
          className="min-h-[36px] px-3 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-[#F4F1EA] flex items-center gap-1"
        >
          <X className="w-3.5 h-3.5" />
          <span>{isNew ? 'បោះបង់' : 'បិទ'}</span>
        </button>
      </div>

      {/* Drive Folder Link + Gemini Auto-Title */}
      <div className="grid lg:grid-cols-[1fr_240px] gap-6">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#9A9890]">
              តំណ Google Drive Folder (Public Link) — ស្រង់ Folder ID ដោយស្វ័យប្រវត្តិ
            </label>
            <input
              type="text"
              placeholder="https://drive.google.com/drive/folders/1AbCDef..."
              value={driveFolderUrl}
              onChange={(e) => setDriveFolderUrl(e.target.value)}
              className="w-full min-h-[44px] bg-[#090A0D] border border-white/10 rounded-lg px-3.5 text-sm font-mono text-[#F4F1EA] focus:outline-none focus:border-[#D4A24C]"
            />
            {driveFolderUrl && (
              <p className="text-xs text-[#9A9890]">
                {detectedFolderId ? (
                  <>
                    Folder ID ដែលរកឃើញ៖{' '}
                    <span className="font-mono text-[#D4A24C]">{detectedFolderId}</span>
                  </>
                ) : (
                  <span className="text-amber-300">មិនទាន់រកឃើញ Folder ID ត្រឹមត្រូវទេ</span>
                )}
              </p>
            )}
          </div>

          <div className="grid sm:grid-cols-[1fr_auto] gap-3 items-end">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#9A9890]">
                ឈ្មោះឯកសារ ឬកំណត់ចំណាំ (សម្រាប់ Gemini AI Auto-Title)
              </label>
              <input
                type="text"
                placeholder="ឧ. Copy_of_Love_in_Angkor_1080p_Ep01-20"
                value={aiNote}
                onChange={(e) => setAiNote(e.target.value)}
                className="w-full min-h-[44px] bg-[#090A0D] border border-white/10 rounded-lg px-3.5 text-sm text-[#F4F1EA] focus:outline-none focus:border-[#D4A24C]"
              />
            </div>
            <button
              type="button"
              disabled={aiBusy}
              onClick={handleGeminiAutoTitle}
              className="min-h-[44px] px-4 rounded-lg bg-[#D4A24C] hover:bg-[#E5B869] disabled:opacity-60 text-[#090A0D] text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
            >
              {aiBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>{aiBusy ? 'កំពុងវិភាគ...' : 'Auto Title (AI)'}</span>
            </button>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#9A9890]">ចំណងជើងខ្មែរ *</label>
              <input
                type="text"
                required
                value={khmerTitle}
                onChange={(e) => setKhmerTitle(e.target.value)}
                placeholder="និស្ស័យស្នេហ៍រាជវាំង"
                className="w-full min-h-[44px] bg-[#090A0D] border border-white/10 rounded-lg px-3.5 text-sm text-[#F4F1EA] focus:outline-none focus:border-[#D4A24C]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#9A9890]">ចំណងជើងអង់គ្លេស</label>
              <input
                type="text"
                value={englishTitle}
                onChange={(e) => setEnglishTitle(e.target.value)}
                placeholder="Royal Destiny"
                className="w-full min-h-[44px] bg-[#090A0D] border border-white/10 rounded-lg px-3.5 text-sm text-[#F4F1EA] focus:outline-none focus:border-[#D4A24C]"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#9A9890]">ប្រភេទរឿង (Genre)</label>
              <input
                type="text"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                placeholder="មនោសញ្ចេតនា"
                className="w-full min-h-[44px] bg-[#090A0D] border border-white/10 rounded-lg px-3.5 text-sm text-[#F4F1EA] focus:outline-none focus:border-[#D4A24C]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#9A9890]">ទម្រង់បង្ហាញថត Drive</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDriveViewMode('grid')}
                  className={`min-h-[44px] rounded-lg border text-xs font-medium ${
                    driveViewMode === 'grid'
                      ? 'bg-[#D4A24C]/15 border-[#D4A24C] text-[#F4F1EA]'
                      : 'bg-[#090A0D] border-white/10 text-[#9A9890]'
                  }`}
                >
                  Grid View
                </button>
                <button
                  type="button"
                  onClick={() => setDriveViewMode('list')}
                  className={`min-h-[44px] rounded-lg border text-xs font-medium ${
                    driveViewMode === 'list'
                      ? 'bg-[#D4A24C]/15 border-[#D4A24C] text-[#F4F1EA]'
                      : 'bg-[#090A0D] border-white/10 text-[#9A9890]'
                  }`}
                >
                  List View
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#9A9890]">សង្ខេបសាច់រឿង</label>
            <textarea
              rows={2}
              value={synopsis}
              onChange={(e) => setSynopsis(e.target.value)}
              placeholder="សង្ខេបខ្លីអំពីរឿងនេះ..."
              className="w-full bg-[#090A0D] border border-white/10 rounded-lg p-3 text-sm text-[#F4F1EA] focus:outline-none focus:border-[#D4A24C]"
            />
          </div>
        </div>

        {/* Thumbnail upload & URL */}
        <div className="space-y-3">
          <p className="text-xs font-medium text-[#9A9890]">រូបភាព Thumbnail</p>
          <div className="aspect-[3/4] w-full rounded-xl overflow-hidden border border-white/10 bg-[#090A0D]">
            <PosterImage
              src={thumbnailUrl}
              alt={khmerTitle || 'Preview'}
              title={khmerTitle || 'Thumbnail Preview'}
              className="w-full h-full"
            />
          </div>
          <input
            type="text"
            placeholder="បិទភ្ជាប់ Image URL..."
            value={thumbnailUrl.startsWith('data:') ? '' : thumbnailUrl}
            onChange={(e) => setThumbnailUrl(e.target.value)}
            className="w-full min-h-[40px] bg-[#090A0D] border border-white/10 rounded-lg px-3 text-xs text-[#F4F1EA] focus:outline-none focus:border-[#D4A24C]"
          />
          <label className="w-full min-h-[40px] rounded-lg border border-dashed border-white/20 hover:border-[#D4A24C]/60 bg-[#090A0D] text-xs text-[#F4F1EA] flex items-center justify-center gap-1.5 cursor-pointer">
            <Upload className="w-3.5 h-3.5 text-[#D4A24C]" />
            <span>ផ្ទុករូបភាព Cover</span>
            <input type="file" accept="image/*" className="hidden" onChange={handleThumbUpload} />
          </label>
        </div>
      </div>

      {/* Switches */}
      <div className="flex flex-wrap gap-6 border-y border-white/10 py-4">
        <label className="flex items-center gap-2.5 text-sm text-[#F4F1EA] cursor-pointer">
          <input
            type="checkbox"
            checked={featured}
            onChange={(e) => setFeatured(e.target.checked)}
            className="w-4 h-4 accent-[#D4A24C]"
          />
          <span>ដាក់ជារឿងពិសេស (Pin Featured)</span>
        </label>
        <label className="flex items-center gap-2.5 text-sm text-[#F4F1EA] cursor-pointer">
          <input
            type="checkbox"
            checked={published}
            onChange={(e) => setPublished(e.target.checked)}
            className="w-4 h-4 accent-[#D4A24C]"
          />
          <span>ផ្សព្វផ្សាយឱ្យអ្នកប្រើមើលឃើញ (Published)</span>
        </label>
      </div>

      {/* Individual Episode Drive Links */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Film className="w-4 h-4 text-[#D4A24C]" />
          <h4 className="text-sm font-semibold text-[#F4F1EA]">
            បញ្ជីភាគ Google Drive (ចាក់តាមភាគរលូន)
          </h4>
        </div>

        <div className="grid sm:grid-cols-[200px_1fr_auto] gap-2">
          <input
            type="text"
            placeholder="ឈ្មោះភាគ (ឧ. ភាគ 01)"
            value={newEpTitle}
            onChange={(e) => setNewEpTitle(e.target.value)}
            className="min-h-[42px] bg-[#090A0D] border border-white/10 rounded-lg px-3 text-xs text-[#F4F1EA] focus:outline-none focus:border-[#D4A24C]"
          />
          <input
            type="text"
            placeholder="https://drive.google.com/file/d/FILE_ID/view"
            value={newEpUrl}
            onChange={(e) => setNewEpUrl(e.target.value)}
            className="min-h-[42px] bg-[#090A0D] border border-white/10 rounded-lg px-3 text-xs font-mono text-[#F4F1EA] focus:outline-none focus:border-[#D4A24C]"
          />
          <button
            type="button"
            onClick={handleAddEpisode}
            className="min-h-[42px] px-4 rounded-lg bg-[#171A21] hover:bg-white/10 border border-white/10 text-xs font-medium text-[#F4F1EA] flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4 text-[#D4A24C]" />
            <span>បន្ថែមភាគ</span>
          </button>
        </div>
        {newEpUrl && detectedNewEpFileId && (
          <p className="text-[11px] text-[#9A9890]">
            File ID: <span className="font-mono text-[#D4A24C]">{detectedNewEpFileId}</span>
          </p>
        )}

        {episodes.length > 0 && (
          <div className="divide-y divide-white/10 bg-[#090A0D] border border-white/10 rounded-lg">
            {episodes.map((ep, idx) => (
              <div key={ep.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#F4F1EA] truncate">
                    {idx + 1}. {ep.title}
                  </p>
                  <p className="text-[11px] font-mono text-[#9A9890] truncate">
                    {ep.driveFileId || ep.driveFileUrl}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveEpisode(ep.id)}
                  className="p-1.5 text-[#9A9890] hover:text-red-400"
                  title="លុបភាគ"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex justify-end gap-3 pt-2">
        <button
          type="button"
          onClick={() => {
            if (isNew) clearDraft();
            onCancel();
          }}
          className="min-h-[44px] px-5 rounded-lg bg-[#171A21] hover:bg-white/10 border border-white/10 text-sm text-[#F4F1EA]"
        >
          {isNew ? 'បោះបង់' : 'បិទ'}
        </button>
        <button
          type="submit"
          disabled={saving}
          className="min-h-[44px] px-6 rounded-lg bg-[#D4A24C] hover:bg-[#E5B869] disabled:opacity-60 text-[#090A0D] text-sm font-semibold flex items-center gap-2"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'កំពុងរក្សាទុក...' : isNew ? 'បង្កើត & រក្សាទុកថតរឿង' : 'រក្សាទុក & បិទ'}</span>
        </button>
      </div>
    </form>
  );
}
