import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  DEFAULT_CATEGORIES,
  FIELD_LIMITS,
  MASTERY_LEVELS,
  type KotobaDraft,
  type KotobaEntry,
  type MasteryLevel,
} from '../types/kotoba';
import { sanitizeKotobaDraft, validateKotobaEntry } from '../utils/kotobaLogic';

interface EditEntryModalProps {
  entry: KotobaEntry | null;
  onClose: () => void;
  onSave: (entryId: string, draft: KotobaDraft) => Promise<void>;
}

export function EditEntryModal({ entry, onClose, onSave }: EditEntryModalProps) {
  const [draft, setDraft] = useState<KotobaDraft>({
    kana: '',
    romaji: '',
    meaning: '',
    usageContext: '',
    exampleJapanese: '',
    exampleEnglish: '',
    week: 'Week 1',
    category: 'Greetings',
    mastery: 'New',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (entry) {
      setDraft({
        kana: entry.kana,
        romaji: entry.romaji,
        meaning: entry.meaning,
        usageContext: entry.usageContext,
        exampleJapanese: entry.exampleJapanese,
        exampleEnglish: entry.exampleEnglish,
        week: entry.week,
        category: entry.category,
        mastery: entry.mastery,
      });
      setErrors({});
    }
  }, [entry]);

  if (!entry) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateKotobaEntry(draft);
    if (!validation.valid) {
      setErrors(validation.errors as Record<string, string>);
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      await onSave(entry.id, sanitizeKotobaDraft(draft));
      onClose();
    } catch (err) {
      setErrors({
        kana: err instanceof Error ? err.message : 'Failed to update entry.',
      });
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full px-3 py-2 text-sm rounded-lg border border-[#2B2E34] bg-[#141619] text-[#ECEAE4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6CA0DC]';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-entry-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[1px]"
    >
      <div className="w-full max-w-xl max-h-[90vh] flex flex-col bg-[#1A1C1F] border border-[#2B2E34] rounded-xl overflow-hidden shadow-xl">
        <div className="px-6 py-4 border-b border-[#2B2E34] flex items-center justify-between">
          <h2 id="edit-entry-title" className="text-base font-semibold text-[#ECEAE4]">
            Edit Kotoba Entry
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit dialog"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[#9E9B93] hover:text-[#ECEAE4] hover:bg-[#262930] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="edit-kana" className="block text-xs font-medium text-[#CFCBC2] mb-1">
                Kotoba (Kana / Kanji) *
              </label>
              <input
                id="edit-kana"
                type="text"
                required
                maxLength={FIELD_LIMITS.kanaMax}
                value={draft.kana}
                onChange={(e) => setDraft({ ...draft, kana: e.target.value })}
                className={`${inputClass} font-jp text-base`}
              />
              {errors.kana && (
                <p className="text-xs text-[#F07D73] mt-1">{errors.kana}</p>
              )}
            </div>

            <div>
              <label htmlFor="edit-romaji" className="block text-xs font-medium text-[#CFCBC2] mb-1">
                Pronunciation (Romaji) *
              </label>
              <input
                id="edit-romaji"
                type="text"
                required
                maxLength={FIELD_LIMITS.romajiMax}
                value={draft.romaji}
                onChange={(e) => setDraft({ ...draft, romaji: e.target.value })}
                className={inputClass}
              />
              {errors.romaji && (
                <p className="text-xs text-[#F07D73] mt-1">{errors.romaji}</p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="edit-meaning" className="block text-xs font-medium text-[#CFCBC2] mb-1">
              Practical Meaning *
            </label>
            <input
              id="edit-meaning"
              type="text"
              required
              maxLength={FIELD_LIMITS.meaningMax}
              value={draft.meaning}
              onChange={(e) => setDraft({ ...draft, meaning: e.target.value })}
              className={inputClass}
            />
            {errors.meaning && (
              <p className="text-xs text-[#F07D73] mt-1">{errors.meaning}</p>
            )}
          </div>

          <div>
            <label htmlFor="edit-context" className="block text-xs font-medium text-[#CFCBC2] mb-1">
              When to Use (Context / Event)
            </label>
            <textarea
              id="edit-context"
              rows={2}
              maxLength={FIELD_LIMITS.usageContextMax}
              value={draft.usageContext}
              onChange={(e) => setDraft({ ...draft, usageContext: e.target.value })}
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="edit-ex-jp" className="block text-xs font-medium text-[#CFCBC2] mb-1">
                Example Sentence (Japanese)
              </label>
              <input
                id="edit-ex-jp"
                type="text"
                maxLength={FIELD_LIMITS.exampleJapaneseMax}
                value={draft.exampleJapanese}
                onChange={(e) => setDraft({ ...draft, exampleJapanese: e.target.value })}
                className={`${inputClass} font-jp`}
              />
            </div>
            <div>
              <label htmlFor="edit-ex-en" className="block text-xs font-medium text-[#CFCBC2] mb-1">
                Example Sentence (English)
              </label>
              <input
                id="edit-ex-en"
                type="text"
                maxLength={FIELD_LIMITS.exampleEnglishMax}
                value={draft.exampleEnglish}
                onChange={(e) => setDraft({ ...draft, exampleEnglish: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="edit-week" className="block text-xs font-medium text-[#CFCBC2] mb-1">
                Week *
              </label>
              <input
                id="edit-week"
                type="text"
                required
                maxLength={FIELD_LIMITS.weekMax}
                value={draft.week}
                onChange={(e) => setDraft({ ...draft, week: e.target.value })}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="edit-category" className="block text-xs font-medium text-[#CFCBC2] mb-1">
                Category *
              </label>
              <input
                id="edit-category"
                type="text"
                list="edit-categories-datalist"
                required
                maxLength={FIELD_LIMITS.categoryMax}
                value={draft.category}
                onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                className={inputClass}
              />
              <datalist id="edit-categories-datalist">
                {DEFAULT_CATEGORIES.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="edit-mastery" className="block text-xs font-medium text-[#CFCBC2] mb-1">
                Mastery Level
              </label>
              <select
                id="edit-mastery"
                value={draft.mastery}
                onChange={(e) => setDraft({ ...draft, mastery: e.target.value as MasteryLevel })}
                className={inputClass}
              >
                {MASTERY_LEVELS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="pt-4 border-t border-[#262930] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-[#2B2E34] text-[#CFCBC2] hover:bg-[#23262B] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-[#2B5C8A] hover:bg-[#356DA3] text-white disabled:opacity-40 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
