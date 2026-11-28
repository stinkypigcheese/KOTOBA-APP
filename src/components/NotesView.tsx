import {
  CheckCircle2,
  Circle,
  Loader2,
  Pencil,
  RotateCw,
  Trash2,
  Volume2,
} from 'lucide-react';
import { memo, useCallback, useState } from 'react';
import type { KotobaEntry, MasteryLevel } from '../types/kotoba';

interface NotesViewProps {
  entries: KotobaEntry[];
  totalEntriesCount: number;
  hideRomaji: boolean;
  studyMode: boolean;
  playingAudioId: string | null;
  loadingAudioId: string | null;
  onPlayAudio: (audioKey: string, text: string) => void;
  onCycleMastery: (entry: KotobaEntry) => void;
  onEditEntry: (entry: KotobaEntry) => void;
  onDeleteEntry: (entry: KotobaEntry) => void;
  onResetFilters: () => void;
  onLoadStarterWords: () => void;
}

const MASTERY_STYLES: Record<MasteryLevel, string> = {
  New: 'text-[#8DB7E2] border-[#2C3A4A] hover:bg-[#1E2733]',
  Review: 'text-[#E7B56B] border-[#493B27] hover:bg-[#2C241A]',
  Mastered: 'text-[#78C9A1] border-[#244034] hover:bg-[#1A2B24]',
};

function MasteryButton({
  mastery,
  kana,
  onClick,
}: {
  mastery: MasteryLevel;
  kana: string;
  onClick: () => void;
}) {
  const Icon =
    mastery === 'Mastered' ? CheckCircle2 : mastery === 'Review' ? RotateCw : Circle;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Change mastery for ${kana}, currently ${mastery}`}
      title="Tap to cycle Mastery (New → Review → Mastered)"
      className={`inline-flex items-center gap-1.5 h-9 px-2.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6CA0DC] ${MASTERY_STYLES[mastery]}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{mastery}</span>
    </button>
  );
}

function AudioButton({
  audioKey,
  label,
  isPlaying,
  isLoading,
  onClick,
}: {
  audioKey: string;
  label: string;
  isPlaying: boolean;
  isLoading: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      data-audio-key={audioKey}
      onClick={onClick}
      aria-label={label}
      className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6CA0DC] ${
        isPlaying
          ? 'bg-[#2B5C8A] text-white border-[#2B5C8A]'
          : 'border-[#2B2E34] text-[#9E9B93] hover:text-[#8FC0F2] hover:border-[#3E434C]'
      }`}
    >
      {isLoading ? (
        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
      ) : (
        <Volume2 className="w-4 h-4" aria-hidden="true" />
      )}
    </button>
  );
}

interface VocabRowProps {
  entry: KotobaEntry;
  hideRomaji: boolean;
  studyMode: boolean;
  isRevealed: boolean;
  isWordPlaying: boolean;
  isWordLoading: boolean;
  isExamplePlaying: boolean;
  isExampleLoading: boolean;
  onToggleReveal: (id: string) => void;
  onPlayAudio: (audioKey: string, text: string) => void;
  onCycleMastery: (entry: KotobaEntry) => void;
  onEditEntry: (entry: KotobaEntry) => void;
  onDeleteEntry: (entry: KotobaEntry) => void;
}

const DesktopVocabRow = memo(function DesktopVocabRow({
  entry,
  hideRomaji,
  studyMode,
  isRevealed,
  isWordPlaying,
  isWordLoading,
  isExamplePlaying,
  isExampleLoading,
  onToggleReveal,
  onPlayAudio,
  onCycleMastery,
  onEditEntry,
  onDeleteEntry,
}: VocabRowProps) {
  const wordAudioKey = `word:${entry.id}`;
  const exAudioKey = `example:${entry.id}`;
  const isBlurred = studyMode && !isRevealed;

  return (
    <tr
      data-testid="kotoba-row"
      className="align-top hover:bg-[#1F2227]/60 transition-colors"
    >
      {/* Kotoba & Romaji */}
      <td className="py-3.5 pl-5 pr-4">
        <div className="flex items-start gap-3">
          <AudioButton
            audioKey={wordAudioKey}
            label={`Play pronunciation for ${entry.kana}`}
            isPlaying={isWordPlaying}
            isLoading={isWordLoading}
            onClick={() => onPlayAudio(wordAudioKey, entry.kana)}
          />
          <div className="min-w-0 space-y-0.5">
            <p className="font-jp text-[20px] font-medium leading-snug text-[#ECEAE4] break-words">
              {entry.kana}
            </p>
            {!hideRomaji && (
              <p className="text-sm text-[#9E9B93]">{entry.romaji}</p>
            )}
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#8E8B82] pt-0.5">
              <span>{entry.week}</span>
              <span aria-hidden="true">·</span>
              <span>{entry.category}</span>
            </div>
          </div>
        </div>
      </td>

      {/* Practical Meaning & When to Use */}
      <td className="py-3.5 px-4">
        {isBlurred ? (
          <button
            type="button"
            onClick={() => onToggleReveal(entry.id)}
            aria-label={`Reveal meaning for ${entry.kana}`}
            className="group text-left w-full rounded-lg p-2 -m-2 hover:bg-[#252830] transition-colors cursor-pointer"
          >
            <p className="text-[15px] font-medium text-[#ECEAE4] blur-[6px] select-none">
              {entry.meaning}
            </p>
            <p className="text-xs text-[#6CA0DC] mt-1 font-medium">
              Click to reveal meaning
            </p>
          </button>
        ) : (
          <div className="space-y-1">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[15px] font-medium text-[#ECEAE4] leading-snug">
                {entry.meaning}
              </p>
              {studyMode && (
                <button
                  type="button"
                  onClick={() => onToggleReveal(entry.id)}
                  className="text-xs text-[#8E8B82] hover:text-[#ECEAE4] shrink-0 cursor-pointer"
                >
                  Hide
                </button>
              )}
            </div>
            {entry.usageContext && (
              <p className="text-xs text-[#9E9B93] leading-relaxed">
                {entry.usageContext}
              </p>
            )}
          </div>
        )}
      </td>

      {/* Example Sentence */}
      <td className="py-3.5 px-4">
        {entry.exampleJapanese ? (
          <div className="flex items-start gap-2.5">
            <AudioButton
              audioKey={exAudioKey}
              label={`Play example sentence for ${entry.kana}`}
              isPlaying={isExamplePlaying}
              isLoading={isExampleLoading}
              onClick={() => onPlayAudio(exAudioKey, entry.exampleJapanese)}
            />
            <div className="min-w-0 space-y-0.5">
              <p className="font-jp text-[15px] leading-relaxed text-[#ECEAE4]">
                {entry.exampleJapanese}
              </p>
              {entry.exampleEnglish && (
                <p
                  className={`text-xs text-[#9E9B93] leading-relaxed transition ${
                    isBlurred ? 'blur-[5px] select-none' : ''
                  }`}
                >
                  {entry.exampleEnglish}
                </p>
              )}
            </div>
          </div>
        ) : (
          <span className="text-xs text-[#8E8B82]">No example sentence yet</span>
        )}
      </td>

      {/* Mastery & Row Actions */}
      <td className="py-3.5 pl-4 pr-5">
        <div className="flex flex-col items-end gap-2">
          <MasteryButton
            mastery={entry.mastery}
            kana={entry.kana}
            onClick={() => onCycleMastery(entry)}
          />
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onEditEntry(entry)}
              aria-label={`Edit ${entry.kana}`}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[#9E9B93] hover:text-[#ECEAE4] hover:bg-[#262930] transition-colors cursor-pointer"
            >
              <Pencil className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onDeleteEntry(entry)}
              aria-label={`Delete ${entry.kana}`}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[#9E9B93] hover:text-[#F07D73] hover:bg-[#331F21] transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </td>
    </tr>
  );
});

const MobileVocabCard = memo(function MobileVocabCard({
  entry,
  hideRomaji,
  studyMode,
  isRevealed,
  isWordPlaying,
  isWordLoading,
  isExamplePlaying,
  isExampleLoading,
  onToggleReveal,
  onPlayAudio,
  onCycleMastery,
  onEditEntry,
  onDeleteEntry,
}: VocabRowProps) {
  const wordAudioKey = `word:${entry.id}`;
  const exAudioKey = `example:${entry.id}`;
  const isBlurred = studyMode && !isRevealed;

  return (
    <article data-testid="kotoba-card" className="p-4 space-y-3">
      {/* Top row: Kana + Audio + Mastery */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <AudioButton
            audioKey={wordAudioKey}
            label={`Play pronunciation for ${entry.kana}`}
            isPlaying={isWordPlaying}
            isLoading={isWordLoading}
            onClick={() => onPlayAudio(wordAudioKey, entry.kana)}
          />
          <div className="min-w-0">
            <h3 className="font-jp text-[21px] font-medium leading-snug text-[#ECEAE4] break-words">
              {entry.kana}
            </h3>
            {!hideRomaji && (
              <p className="text-sm text-[#9E9B93] mt-0.5">{entry.romaji}</p>
            )}
          </div>
        </div>
        <MasteryButton
          mastery={entry.mastery}
          kana={entry.kana}
          onClick={() => onCycleMastery(entry)}
        />
      </div>

      {/* Practical meaning & context */}
      {isBlurred ? (
        <button
          type="button"
          onClick={() => onToggleReveal(entry.id)}
          aria-label={`Reveal meaning for ${entry.kana}`}
          className="w-full text-left py-2 px-3 rounded-lg bg-[#16181B] border border-[#262930] cursor-pointer"
        >
          <p className="text-sm font-medium text-[#ECEAE4] blur-[6px] select-none">
            {entry.meaning}
          </p>
          <p className="text-xs text-[#6CA0DC] mt-1 font-medium">
            Tap to reveal meaning
          </p>
        </button>
      ) : (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-base font-medium text-[#ECEAE4]">{entry.meaning}</p>
            {studyMode && (
              <button
                type="button"
                onClick={() => onToggleReveal(entry.id)}
                className="text-xs text-[#8E8B82] hover:text-[#ECEAE4] cursor-pointer"
              >
                Hide
              </button>
            )}
          </div>
          {entry.usageContext && (
            <p className="text-xs text-[#9E9B93] leading-relaxed">
              {entry.usageContext}
            </p>
          )}
        </div>
      )}

      {/* Example sentence */}
      {entry.exampleJapanese && (
        <div className="pt-2.5 border-t border-[#24272D] flex items-start gap-2.5">
          <AudioButton
            audioKey={exAudioKey}
            label={`Play example sentence for ${entry.kana}`}
            isPlaying={isExamplePlaying}
            isLoading={isExampleLoading}
            onClick={() => onPlayAudio(exAudioKey, entry.exampleJapanese)}
          />
          <div className="min-w-0 space-y-0.5">
            <p className="font-jp text-[15px] leading-relaxed text-[#ECEAE4]">
              {entry.exampleJapanese}
            </p>
            {entry.exampleEnglish && (
              <p
                className={`text-xs text-[#9E9B93] ${
                  isBlurred ? 'blur-[5px] select-none' : ''
                }`}
              >
                {entry.exampleEnglish}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Footer: unboxed metadata + actions */}
      <div className="flex items-center justify-between pt-1">
        <div className="flex items-center gap-1.5 text-xs text-[#8E8B82]">
          <span>{entry.week}</span>
          <span aria-hidden="true">·</span>
          <span>{entry.category}</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onEditEntry(entry)}
            aria-label={`Edit ${entry.kana}`}
            className="inline-flex items-center justify-center w-11 h-11 rounded-lg text-[#9E9B93] hover:text-[#ECEAE4] hover:bg-[#262930]"
          >
            <Pencil className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onDeleteEntry(entry)}
            aria-label={`Delete ${entry.kana}`}
            className="inline-flex items-center justify-center w-11 h-11 rounded-lg text-[#9E9B93] hover:text-[#F07D73]"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
});

export function NotesView({
  entries,
  totalEntriesCount,
  hideRomaji,
  studyMode,
  playingAudioId,
  loadingAudioId,
  onPlayAudio,
  onCycleMastery,
  onEditEntry,
  onDeleteEntry,
  onResetFilters,
  onLoadStarterWords,
}: NotesViewProps) {
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});

  const handleToggleReveal = useCallback((id: string) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  if (totalEntriesCount === 0) {
    return (
      <div className="bg-[#1A1C1F] border border-[#2B2E34] rounded-xl p-10 text-center space-y-4">
        <p className="font-jp text-2xl text-[#9E9B93]">ことば</p>
        <div className="space-y-1 max-w-md mx-auto">
          <h2 className="text-base font-semibold text-[#ECEAE4]">
            Your Kotoba notebook is empty
          </h2>
          <p className="text-sm text-[#9E9B93]">
            Use Import JSON above to restore a saved vocabulary backup, or load starter words to begin studying.
          </p>
        </div>
        <button
          type="button"
          onClick={onLoadStarterWords}
          className="px-4 py-2 text-sm font-medium rounded-lg bg-[#2B5C8A] hover:bg-[#356DA3] text-white transition-colors cursor-pointer"
        >
          Load Starter Words
        </button>
      </div>
    );
  }

  if (entries.length === 0) {
    return (
      <div className="bg-[#1A1C1F] border border-[#2B2E34] rounded-xl p-10 text-center space-y-3">
        <h2 className="text-base font-semibold text-[#ECEAE4]">
          No vocabulary entries match these filters
        </h2>
        <p className="text-sm text-[#9E9B93]">
          Try clearing your search query or switching Week or Category filters.
        </p>
        <button
          type="button"
          onClick={onResetFilters}
          className="px-4 py-2 text-sm font-medium rounded-lg border border-[#2B2E34] text-[#ECEAE4] hover:bg-[#23262B] transition-colors cursor-pointer"
        >
          Clear Filters
        </button>
      </div>
    );
  }

  return (
    <div className="bg-[#1A1C1F] border border-[#2B2E34] rounded-xl overflow-hidden">
      {/* Desktop / Tablet Scannable Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#2B2E34] bg-[#16181B]">
              <th
                scope="col"
                className="py-2.5 pl-5 pr-4 text-xs font-medium text-[#9E9B93] w-[26%]"
              >
                Kotoba &amp; Reading
              </th>
              <th
                scope="col"
                className="py-2.5 px-4 text-xs font-medium text-[#9E9B93] w-[30%]"
              >
                Practical Meaning &amp; Context
              </th>
              <th
                scope="col"
                className="py-2.5 px-4 text-xs font-medium text-[#9E9B93] w-[29%]"
              >
                Example Sentence
              </th>
              <th
                scope="col"
                className="py-2.5 pl-4 pr-5 text-xs font-medium text-[#9E9B93] text-right w-[15%]"
              >
                Mastery
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#262930]">
            {entries.map((entry) => {
              const wordAudioKey = `word:${entry.id}`;
              const exAudioKey = `example:${entry.id}`;
              return (
                <DesktopVocabRow
                  key={entry.id}
                  entry={entry}
                  hideRomaji={hideRomaji}
                  studyMode={studyMode}
                  isRevealed={Boolean(revealedIds[entry.id])}
                  isWordPlaying={playingAudioId === wordAudioKey}
                  isWordLoading={loadingAudioId === wordAudioKey}
                  isExamplePlaying={playingAudioId === exAudioKey}
                  isExampleLoading={loadingAudioId === exAudioKey}
                  onToggleReveal={handleToggleReveal}
                  onPlayAudio={onPlayAudio}
                  onCycleMastery={onCycleMastery}
                  onEditEntry={onEditEntry}
                  onDeleteEntry={onDeleteEntry}
                />
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Touch-Friendly Cards */}
      <div className="md:hidden divide-y divide-[#262930]">
        {entries.map((entry) => {
          const wordAudioKey = `word:${entry.id}`;
          const exAudioKey = `example:${entry.id}`;
          return (
            <MobileVocabCard
              key={entry.id}
              entry={entry}
              hideRomaji={hideRomaji}
              studyMode={studyMode}
              isRevealed={Boolean(revealedIds[entry.id])}
              isWordPlaying={playingAudioId === wordAudioKey}
              isWordLoading={loadingAudioId === wordAudioKey}
              isExamplePlaying={playingAudioId === exAudioKey}
              isExampleLoading={loadingAudioId === exAudioKey}
              onToggleReveal={handleToggleReveal}
              onPlayAudio={onPlayAudio}
              onCycleMastery={onCycleMastery}
              onEditEntry={onEditEntry}
              onDeleteEntry={onDeleteEntry}
            />
          );
        })}
      </div>
    </div>
  );
}
