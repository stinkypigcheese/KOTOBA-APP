import {
  ArrowLeft,
  BookOpen,
  Check,
  Eye,
  EyeOff,
  Headphones,
  Loader2,
  RotateCcw,
  Volume2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { preloadJapaneseAudio } from '../services/audioService';
import type { KotobaEntry, MasteryLevel, QuizStyle } from '../types/kotoba';
import { getNextPreloadTexts } from '../utils/audioUtils';
import { computeSessionProgress } from '../utils/kotobaLogic';

interface FlashcardViewProps {
  entries: KotobaEntry[];
  hideRomaji: boolean;
  onToggleHideRomaji: () => void;
  playingAudioId: string | null;
  loadingAudioId: string | null;
  onPlayAudio: (audioKey: string, text: string) => void;
  onSetMastery: (entryId: string, mastery: MasteryLevel) => void;
  onBackToNotes: () => void;
  filterSummary: string;
}

export default function FlashcardView({
  entries,
  hideRomaji,
  onToggleHideRomaji,
  playingAudioId,
  loadingAudioId,
  onPlayAudio,
  onSetMastery,
  onBackToNotes,
  filterSummary,
}: FlashcardViewProps) {
  const [quizStyle, setQuizStyle] = useState<QuizStyle>('reading');
  const [deckIds, setDeckIds] = useState<string[]>(() => entries.map((e) => e.id));
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [gotItCount, setGotItCount] = useState(0);
  const [stillLearningCount, setStillLearningCount] = useState(0);
  const [sessionComplete, setSessionComplete] = useState(false);

  // Sync deck when the set of filtered entry IDs changes
  const incomingKey = useMemo(() => entries.map((e) => e.id).join('|'), [entries]);
  useEffect(() => {
    setDeckIds(entries.map((e) => e.id));
    setCurrentIndex(0);
    setIsFlipped(false);
    setGotItCount(0);
    setStillLearningCount(0);
    setSessionComplete(false);
  }, [incomingKey]);

  const entryMap = useMemo(() => {
    const map = new Map<string, KotobaEntry>();
    for (const e of entries) map.set(e.id, e);
    return map;
  }, [entries]);

  const deck = useMemo(
    () => deckIds.map((id) => entryMap.get(id)).filter((e): e is KotobaEntry => Boolean(e)),
    [deckIds, entryMap]
  );

  const currentCard = deck[currentIndex] ?? null;
  const completedCount = gotItCount + stillLearningCount;
  const progressPercent = computeSessionProgress(completedCount, deck.length);

  // Free zero-quota lookahead: silently warms local IndexedDB from already-saved Vercel Blob clips
  useEffect(() => {
    if (sessionComplete || deck.length === 0) return;

    let cancelled = false;
    const upcomingTexts = getNextPreloadTexts(deck, currentIndex, 3);
    const currentKana = deck[currentIndex]?.kana;
    const queue = currentKana
      ? [currentKana, ...upcomingTexts.filter((t) => t !== currentKana)]
      : upcomingTexts;

    const runPreload = async () => {
      for (const text of queue) {
        if (cancelled) return;
        await preloadJapaneseAudio(text);
      }
    };

    void runPreload();

    return () => {
      cancelled = true;
    };
  }, [deck, currentIndex, sessionComplete]);

  // Keyboard shortcut: Space to flip card
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (sessionComplete || !currentCard) return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(target.tagName)) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setIsFlipped((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [sessionComplete, currentCard]);

  const handleGrade = (mastery: 'Review' | 'Mastered') => {
    if (!currentCard) return;
    onSetMastery(currentCard.id, mastery);
    if (mastery === 'Mastered') {
      setGotItCount((c) => c + 1);
    } else {
      setStillLearningCount((c) => c + 1);
    }

    if (currentIndex + 1 >= deck.length) {
      setSessionComplete(true);
      setIsFlipped(false);
    } else {
      const nextCard = deck[currentIndex + 1];
      setCurrentIndex((i) => i + 1);
      setIsFlipped(false);
      if (quizStyle === 'listening' && nextCard) {
        onPlayAudio(`flashcard-word:${nextCard.id}`, nextCard.kana);
      }
    }
  };

  const handleRestart = () => {
    setCurrentIndex(0);
    setIsFlipped(false);
    setGotItCount(0);
    setStillLearningCount(0);
    setSessionComplete(false);
    if (quizStyle === 'listening' && deck[0]) {
      onPlayAudio(`flashcard-word:${deck[0].id}`, deck[0].kana);
    }
  };

  const handleSwitchStyle = (style: QuizStyle) => {
    setQuizStyle(style);
    setIsFlipped(false);
    if (style === 'listening' && currentCard && !sessionComplete) {
      onPlayAudio(`flashcard-word:${currentCard.id}`, currentCard.kana);
    }
  };

  if (deck.length === 0) {
    return (
      <section className="max-w-2xl mx-auto bg-[#1A1C1F] border border-[#2B2E34] rounded-xl p-10 text-center space-y-4">
        <h1 className="text-xl font-semibold text-[#ECEAE4]">
          No cards in your current filter
        </h1>
        <p className="text-sm text-[#9E9B93]">
          Return to your Notes view to broaden your Week or Category filters before starting a flashcard session.
        </p>
        <button
          type="button"
          onClick={onBackToNotes}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-[#2B5C8A] hover:bg-[#356DA3] text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to Notes
        </button>
      </section>
    );
  }

  const wordAudioKey = currentCard ? `flashcard-word:${currentCard.id}` : '';
  const exampleAudioKey = currentCard ? `flashcard-ex:${currentCard.id}` : '';

  return (
    <section aria-label="Flashcard and listening quiz" className="max-w-2xl mx-auto space-y-5">
      {/* Top Quiz Header */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onBackToNotes}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#9E9B93] hover:text-[#ECEAE4] cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Back to Notes
            </button>
            <span className="text-[#3A3E47]" aria-hidden="true">
              /
            </span>
            <h1 className="text-lg font-semibold text-[#ECEAE4] whitespace-nowrap">
              Active Recall Session
            </h1>
          </div>
          <p className="text-xs text-[#9E9B93] tabular-nums">
            {filterSummary} · {deck.length} {deck.length === 1 ? 'card' : 'cards'}
          </p>
        </div>

        {/* Quiz Style & Romaji Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Quiz style"
            className="inline-flex items-center p-0.5 rounded-lg bg-[#1F2227] border border-[#2B2E34]"
          >
            <button
              type="button"
              aria-pressed={quizStyle === 'reading'}
              onClick={() => handleSwitchStyle('reading')}
              className={`inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                quizStyle === 'reading'
                  ? 'bg-[#2B2F37] text-[#ECEAE4] shadow-xs'
                  : 'text-[#9E9B93] hover:text-[#ECEAE4]'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              Reading Mode
            </button>
            <button
              type="button"
              aria-pressed={quizStyle === 'listening'}
              onClick={() => handleSwitchStyle('listening')}
              className={`inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                quizStyle === 'listening'
                  ? 'bg-[#2B2F37] text-[#ECEAE4] shadow-xs'
                  : 'text-[#9E9B93] hover:text-[#ECEAE4]'
              }`}
            >
              <Headphones className="w-3.5 h-3.5" aria-hidden="true" />
              Listening Mode
            </button>
          </div>

          <button
            type="button"
            aria-pressed={hideRomaji}
            onClick={onToggleHideRomaji}
            className={`inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              hideRomaji
                ? 'bg-[#2B5C8A] text-white border-[#2B5C8A]'
                : 'border-[#2B2E34] bg-[#1A1C1F] text-[#CFCBC2] hover:border-[#3E434C] hover:text-[#ECEAE4]'
            }`}
          >
            {hideRomaji ? (
              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            Hide Romaji
          </button>
        </div>
      </div>

      {/* Session Progress Bar */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs text-[#9E9B93] tabular-nums">
          <span>
            {sessionComplete
              ? `Session complete (${deck.length} of ${deck.length})`
              : `Card ${currentIndex + 1} of ${deck.length}`}
          </span>
          <span>
            {gotItCount} Got It · {stillLearningCount} Still Learning ({progressPercent}%)
          </span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Flashcard session progress"
          className="h-2 w-full rounded-full bg-[#262930] overflow-hidden"
        >
          <div
            className="h-full bg-[#6CA0DC] transition-all duration-200"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* Session Complete Summary */}
      {sessionComplete ? (
        <div className="bg-[#1A1C1F] border border-[#2B2E34] rounded-xl p-8 sm:p-10 text-center space-y-6">
          <div className="space-y-2">
            <p className="font-jp text-2xl text-[#6CA0DC]">おつかれさまでした</p>
            <h2 className="text-xl font-semibold text-[#ECEAE4]">
              Review session complete
            </h2>
            <p className="text-sm text-[#9E9B93] tabular-nums">
              You marked <strong className="text-[#78C9A1]">{gotItCount}</strong> as Mastered and{' '}
              <strong className="text-[#E7B56B]">{stillLearningCount}</strong> as Review.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleRestart}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-[#2B5C8A] hover:bg-[#356DA3] text-white transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              Study Deck Again
            </button>
            <button
              type="button"
              onClick={onBackToNotes}
              className="px-4 py-2.5 text-sm font-medium rounded-lg border border-[#2B2E34] text-[#ECEAE4] hover:bg-[#23262B] transition-colors cursor-pointer"
            >
              Return to Notes
            </button>
          </div>
        </div>
      ) : currentCard ? (
        /* Active Dark Mode Flashcard */
        <div className="space-y-5">
          <div className="bg-[#1A1C1F] border border-[#2B2E34] rounded-xl min-h-[350px] flex flex-col justify-between p-6 sm:p-8">
            {/* Quiet Card Meta Header */}
            <div className="flex items-center justify-between text-xs text-[#8E8B82]">
              <span>
                {currentCard.week} · {currentCard.category}
              </span>
              <span>Current: {currentCard.mastery}</span>
            </div>

            {/* Card Center Content */}
            {!isFlipped ? (
              <div className="py-10 flex flex-col items-center text-center space-y-6">
                {quizStyle === 'reading' ? (
                  <>
                    <p
                      data-testid="flashcard-front-kana"
                      className="font-jp text-3xl sm:text-5xl font-medium leading-snug text-[#ECEAE4] break-words max-w-full"
                    >
                      {currentCard.kana}
                    </p>
                    {!hideRomaji && (
                      <p className="text-base text-[#9E9B93]">{currentCard.romaji}</p>
                    )}
                    <button
                      type="button"
                      onClick={() => onPlayAudio(wordAudioKey, currentCard.kana)}
                      aria-label={`Play audio for ${currentCard.kana}`}
                      className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium rounded-lg border border-[#2B2E34] text-[#CFCBC2] hover:border-[#6CA0DC] hover:text-[#8FC0F2] transition-colors cursor-pointer"
                    >
                      {loadingAudioId === wordAudioKey ? (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Volume2 className="w-4 h-4" aria-hidden="true" />
                      )}
                      Listen
                    </button>
                  </>
                ) : (
                  <>
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-[#9E9B93]">
                        Listening Challenge — text hidden until flipped
                      </p>
                      <p className="text-sm text-[#8E8B82]">
                        Play the Japanese audio, recall the phrase and meaning, then flip to check.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onPlayAudio(wordAudioKey, currentCard.kana)}
                      aria-label="Play hidden word audio"
                      className="inline-flex items-center gap-2.5 h-12 px-6 text-sm font-medium rounded-lg bg-[#2B5C8A] hover:bg-[#356DA3] text-white transition-colors cursor-pointer"
                    >
                      {loadingAudioId === wordAudioKey ? (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Volume2 className="w-4 h-4" aria-hidden="true" />
                      )}
                      {playingAudioId === wordAudioKey ? 'Playing Audio...' : 'Play Japanese Audio'}
                    </button>
                  </>
                )}
              </div>
            ) : (
              /* Flipped Answer View */
              <div className="py-6 space-y-6">
                <div className="flex items-start justify-between gap-4 pb-5 border-b border-[#262930]">
                  <div className="space-y-1 min-w-0">
                    <p className="font-jp text-2xl sm:text-3xl font-medium text-[#ECEAE4] break-words">
                      {currentCard.kana}
                    </p>
                    {!hideRomaji && (
                      <p className="text-sm text-[#9E9B93]">{currentCard.romaji}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onPlayAudio(wordAudioKey, currentCard.kana)}
                    aria-label={`Play pronunciation for ${currentCard.kana}`}
                    className="inline-flex items-center justify-center w-10 h-10 rounded-lg border border-[#2B2E34] text-[#9E9B93] hover:text-[#8FC0F2] shrink-0 cursor-pointer"
                  >
                    {loadingAudioId === wordAudioKey ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Volume2 className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>

                <div className="space-y-4">
                  <div>
                    <p className="text-xs font-medium text-[#8E8B82] mb-1">
                      Practical Meaning
                    </p>
                    <p className="text-lg font-semibold text-[#ECEAE4]">
                      {currentCard.meaning}
                    </p>
                  </div>

                  {currentCard.usageContext && (
                    <div>
                      <p className="text-xs font-medium text-[#8E8B82] mb-1">
                        When to Use
                      </p>
                      <p className="text-sm text-[#CFCBC2] leading-relaxed">
                        {currentCard.usageContext}
                      </p>
                    </div>
                  )}

                  {currentCard.exampleJapanese && (
                    <div className="pt-3 border-t border-[#24272D] flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => onPlayAudio(exampleAudioKey, currentCard.exampleJapanese)}
                        aria-label={`Play example sentence for ${currentCard.kana}`}
                        className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#2B2E34] text-[#9E9B93] hover:text-[#8FC0F2] shrink-0 cursor-pointer mt-0.5"
                      >
                        {loadingAudioId === exampleAudioKey ? (
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Volume2 className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                      <div className="space-y-1">
                        <p className="font-jp text-base text-[#ECEAE4] leading-relaxed">
                          {currentCard.exampleJapanese}
                        </p>
                        {currentCard.exampleEnglish && (
                          <p className="text-xs text-[#9E9B93]">
                            {currentCard.exampleEnglish}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Card Bottom Flip Prompt */}
            <div className="pt-4 border-t border-[#24272D] flex items-center justify-center">
              {!isFlipped ? (
                <button
                  type="button"
                  onClick={() => setIsFlipped(true)}
                  className="w-full sm:w-auto px-6 py-2.5 text-sm font-medium rounded-lg bg-[#2B5C8A] hover:bg-[#356DA3] text-white transition-colors cursor-pointer"
                >
                  Flip Card to Check Answer
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsFlipped(false)}
                  className="text-xs font-medium text-[#9E9B93] hover:text-[#ECEAE4] cursor-pointer"
                >
                  Show Front Again
                </button>
              )}
            </div>
          </div>

          {/* Active Recall Grading Controls (visible after flip) */}
          {isFlipped && (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleGrade('Review')}
                className="inline-flex items-center justify-center gap-2 h-12 px-4 text-sm font-medium rounded-xl border border-[#5C482C] bg-[#2A2218] text-[#E7B56B] hover:bg-[#362B1E] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                Still Learning
              </button>
              <button
                type="button"
                onClick={() => handleGrade('Mastered')}
                className="inline-flex items-center justify-center gap-2 h-12 px-4 text-sm font-medium rounded-xl border border-[#284D3D] bg-[#192D24] text-[#78C9A1] hover:bg-[#213B2F] transition-colors cursor-pointer"
              >
                <Check className="w-4 h-4" aria-hidden="true" />
                Got It
              </button>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
