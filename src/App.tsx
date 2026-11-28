import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ConfirmDialog } from './components/ConfirmDialog';
import { EditEntryModal } from './components/EditEntryModal';
import { NotesView } from './components/NotesView';
import { StudyToolbar } from './components/StudyToolbar';
import { TopBar } from './components/TopBar';
import { auth, completeRedirectSignIn, signInWithGoogle, signOutUser } from './firebase';
import { useDebouncedValue } from './hooks/useDebouncedValue';
import { playJapaneseAudio, stopAllAudio } from './services/audioService';
import {
  clearLastSignedInUid,
  createCloudEntriesBatch,
  deleteCloudEntry,
  ensureUserProfile,
  hasSeededCloudForUser,
  loadCloudCacheEntries,
  loadGuestEntries,
  loadInitialCachedEntries,
  markSeededCloudForUser,
  saveCloudCacheEntries,
  saveGuestEntries,
  setLastSignedInUid,
  subscribeUserEntries,
  updateCloudEntry,
  updateCloudMastery,
  upsertCloudEntriesBatch,
} from './services/kotobaStore';
import {
  createStarterEntries,
  type ActiveView,
  type FilterState,
  type KotobaDraft,
  type KotobaEntry,
  type MasteryLevel,
} from './types/kotoba';
import {
  filterEntries,
  getUniqueCategories,
  getUniqueWeeks,
  mergeImportedEntries,
  nextMasteryLevel,
  sanitizeKotobaDraft,
} from './utils/kotobaLogic';

const FlashcardView = lazy(() => import('./components/FlashcardView'));

const INITIAL_SELECT_FILTERS: Omit<FilterState, 'search'> = {
  week: 'All',
  category: 'All',
  drillWeakOnly: false,
};

export default function App() {
  // Render cached vocabulary immediately on frame 0 without waiting for Auth or network sync
  const [entries, setEntries] = useState<KotobaEntry[]>(() => loadInitialCachedEntries());
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [cloudError, setCloudError] = useState<{ message: string; detail?: string } | null>(null);

  // Study view & preferences (locked to Dark Mode, normal 1.0x speed)
  const [activeView, setActiveView] = useState<ActiveView>('notes');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 200);
  const [selectFilters, setSelectFilters] =
    useState<Omit<FilterState, 'search'>>(INITIAL_SELECT_FILTERS);
  const [hideRomaji, setHideRomaji] = useState(false);
  const [studyMode, setStudyMode] = useState(false);

  // Modals & notifications
  const [editingEntry, setEditingEntry] = useState<KotobaEntry | null>(null);
  const [deletingEntry, setDeletingEntry] = useState<KotobaEntry | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const statusTimerRef = useRef<number | null>(null);

  // Audio playback state
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [loadingAudioId, setLoadingAudioId] = useState<string | null>(null);
  const playingAudioIdRef = useRef<string | null>(null);
  const userRef = useRef<User | null>(null);
  const entriesRef = useRef<KotobaEntry[]>(entries);

  useEffect(() => {
    playingAudioIdRef.current = playingAudioId;
  }, [playingAudioId]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    entriesRef.current = entries;
  }, [entries]);

  const reportCloudError = useCallback((err: unknown) => {
    const raw = err instanceof Error ? err.message : String(err);
    let message = 'Cloud sync encountered an error. You can continue using local mode by signing out.';
    let detail: string | undefined = raw;
    try {
      const parsed = JSON.parse(raw) as {
        error?: string;
        operationType?: string;
        path?: string | null;
      };
      if (parsed?.error) {
        detail = [parsed.operationType, parsed.path, parsed.error].filter(Boolean).join(' · ');
        if (parsed.error.includes('Quota exceeded')) {
          message =
            'Cloud Firestore daily free-tier quota was reached. Sign out to keep studying offline in local guest mode.';
        } else if (parsed.error.toLowerCase().includes('permission')) {
          message =
            'Cloud sync permission check failed. Sign out to continue locally, or sign back in with your verified Google account.';
        } else {
          message = parsed.error;
        }
      }
    } catch {
      // keep raw detail
    }
    setCloudError({ message, detail });
  }, []);

  const showTransientStatus = useCallback((msg: string) => {
    setStatusMessage(msg);
    if (statusTimerRef.current) {
      window.clearTimeout(statusTimerRef.current);
    }
    statusTimerRef.current = window.setTimeout(() => {
      setStatusMessage(null);
    }, 4000);
  }, []);

  // Listen to Firebase Auth state silently in the background
  useEffect(() => {
    void completeRedirectSignIn().catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      setCloudError({
        message: 'Could not complete Google Sign-In.',
        detail: msg,
      });
    });
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Silent background Cloud Firestore sync (backed by IndexedDB persistentLocalCache)
  useEffect(() => {
    if (!authReady) return;

    if (!user) {
      setCloudError(null);
      clearLastSignedInUid();
      setEntries(loadGuestEntries());
      return;
    }

    setCloudError(null);
    let cancelled = false;
    let seedingTriggered = false;

    setLastSignedInUid(user.uid);
    const cachedCloud = loadCloudCacheEntries(user.uid);
    if (cachedCloud) {
      setEntries(cachedCloud);
    }

    // Ensure profile in parallel without blocking cached snapshot delivery
    const profileReady = ensureUserProfile(user).catch((err) => {
      if (!cancelled) {
        reportCloudError(err);
      }
    });

    const unsubscribe = subscribeUserEntries(
      user.uid,
      (cloudEntries, { fromCache }) => {
        if (cancelled) return;

        // Avoid blanking out locally cached entries if IndexedDB cache hasn't hydrated yet
        if (fromCache && cloudEntries.length === 0) {
          return;
        }

        // Only seed starter words once confirmed empty by server for a brand-new user
        if (
          !fromCache &&
          cloudEntries.length === 0 &&
          !hasSeededCloudForUser(user.uid) &&
          !seedingTriggered
        ) {
          seedingTriggered = true;
          markSeededCloudForUser(user.uid);
          const starters = createStarterEntries();
          void profileReady.then(() => {
            if (cancelled) return;
            return createCloudEntriesBatch(
              user.uid,
              starters.map((s) => ({ ...s }))
            ).catch((err) => {
              if (!cancelled) {
                reportCloudError(err);
              }
            });
          });
          return;
        }

        if (cloudEntries.length > 0 && !hasSeededCloudForUser(user.uid)) {
          markSeededCloudForUser(user.uid);
        }

        setCloudError(null);
        saveCloudCacheEntries(user.uid, cloudEntries);
        setEntries(cloudEntries);
      },
      (err) => {
        if (!cancelled) {
          reportCloudError(err);
        }
      }
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [authReady, user, reportCloudError]);

  // Stop audio & clear timer on unmount
  useEffect(() => {
    return () => {
      stopAllAudio();
      if (statusTimerRef.current) {
        window.clearTimeout(statusTimerRef.current);
      }
    };
  }, []);

  // Derived data (200ms debounced search filtering)
  const effectiveFilters = useMemo<FilterState>(
    () => ({
      search: debouncedSearch,
      week: selectFilters.week,
      category: selectFilters.category,
      drillWeakOnly: selectFilters.drillWeakOnly,
    }),
    [debouncedSearch, selectFilters.week, selectFilters.category, selectFilters.drillWeakOnly]
  );

  const weeks = useMemo(() => getUniqueWeeks(entries), [entries]);
  const categories = useMemo(() => getUniqueCategories(entries), [entries]);
  const filteredEntries = useMemo(
    () => filterEntries(entries, effectiveFilters),
    [entries, effectiveFilters]
  );

  const { weakCount, masteredCount } = useMemo(() => {
    let weak = 0;
    let mastered = 0;
    for (const e of entries) {
      if (e.mastery === 'Mastered') mastered += 1;
      else weak += 1;
    }
    return { weakCount: weak, masteredCount: mastered };
  }, [entries]);

  const filterSummary = useMemo(() => {
    const parts: string[] = [];
    if (selectFilters.week !== 'All') parts.push(selectFilters.week);
    if (selectFilters.category !== 'All') parts.push(selectFilters.category);
    if (selectFilters.drillWeakOnly) parts.push('Weak Words (New + Review)');
    if (debouncedSearch.trim()) parts.push(`Search: "${debouncedSearch.trim()}"`);
    return parts.length > 0 ? parts.join(' · ') : 'All Vocabulary Notes';
  }, [selectFilters.week, selectFilters.category, selectFilters.drillWeakOnly, debouncedSearch]);

  // Auth handlers
  const handleSignIn = useCallback(async () => {
    setAuthLoading(true);
    setCloudError(null);
    try {
      const signedInUser = await signInWithGoogle();
      if (signedInUser) {
        showTransientStatus('Signed in with Google');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (!msg.includes('popup-closed-by-user') && !msg.includes('cancelled-popup-request')) {
        const hint =
          code === 'auth/unauthorized-domain'
            ? `Domain "${window.location.hostname}" is not in Firebase Authorized Domains.`
            : 'Could not complete Google Sign-In.';
        setCloudError({ message: hint, detail: code || msg });
      }
    } finally {
      setAuthLoading(false);
    }
  }, [showTransientStatus]);

  const handleSignOut = useCallback(async () => {
    setAuthLoading(true);
    try {
      await signOutUser();
      showTransientStatus('Switched to local guest notebook');
    } catch {
      showTransientStatus('Failed to sign out');
    } finally {
      setAuthLoading(false);
    }
  }, [showTransientStatus]);

  // Audio playback handler (1.0x normal speed, instant interruption, stable callback for memoized rows)
  const handlePlayAudio = useCallback((audioKey: string, text: string) => {
    if (playingAudioIdRef.current === audioKey) {
      stopAllAudio();
      playingAudioIdRef.current = null;
      setPlayingAudioId(null);
      setLoadingAudioId(null);
      return;
    }

    playingAudioIdRef.current = audioKey;
    setLoadingAudioId(audioKey);
    setPlayingAudioId(audioKey);

    void playJapaneseAudio(text, 'Kore', () => {
      setLoadingAudioId((curr) => (curr === audioKey ? null : curr));
    })
      .then((result) => {
        if (result.source === 'fallback') {
          showTransientStatus('Using device voice (Gemini audio limit reached or offline)');
        }
      })
      .finally(() => {
      setLoadingAudioId((curr) => (curr === audioKey ? null : curr));
      setPlayingAudioId((curr) => {
        if (curr === audioKey) {
          playingAudioIdRef.current = null;
          return null;
        }
        return curr;
      });
    });
  }, [showTransientStatus]);

  // CRUD operations (Cloud Firestore when signed in, localStorage when guest)
  const handleUpdateEntry = useCallback(
    async (entryId: string, draft: KotobaDraft) => {
      const clean = sanitizeKotobaDraft(draft);
      const currentUser = userRef.current;
      if (currentUser) {
        await updateCloudEntry(currentUser.uid, entryId, clean);
      } else {
        setEntries((prev) => {
          const next = prev.map((item) =>
            item.id === entryId
              ? {
                  ...item,
                  ...clean,
                  mastery: clean.mastery ?? item.mastery,
                  updatedAtMs: Date.now(),
                }
              : item
          );
          saveGuestEntries(next);
          return next;
        });
      }
      showTransientStatus('Updated entry');
    },
    [showTransientStatus]
  );

  const handleSetMastery = useCallback(async (entryId: string, mastery: MasteryLevel) => {
    const currentUser = userRef.current;
    if (currentUser) {
      try {
        await updateCloudMastery(currentUser.uid, entryId, mastery);
      } catch (err) {
        reportCloudError(err);
      }
    } else {
      setEntries((prev) => {
        const next = prev.map((item) =>
          item.id === entryId ? { ...item, mastery, updatedAtMs: Date.now() } : item
        );
        saveGuestEntries(next);
        return next;
      });
    }
  }, [reportCloudError]);

  const handleCycleMastery = useCallback(
    (entry: KotobaEntry) => {
      const next = nextMasteryLevel(entry.mastery);
      void handleSetMastery(entry.id, next);
    },
    [handleSetMastery]
  );

  const handleConfirmDelete = useCallback(async () => {
    if (!deletingEntry) return;
    const target = deletingEntry;
    setDeletingEntry(null);

    const currentUser = userRef.current;
    if (currentUser) {
      try {
        await deleteCloudEntry(currentUser.uid, target.id);
      } catch (err) {
        reportCloudError(err);
        return;
      }
    } else {
      setEntries((prev) => {
        const next = prev.filter((item) => item.id !== target.id);
        saveGuestEntries(next);
        return next;
      });
    }
    showTransientStatus(`Deleted "${target.kana}"`);
  }, [deletingEntry, reportCloudError, showTransientStatus]);

  const handleImportParsedEntries = useCallback(
    async (parsedEntries: KotobaEntry[]) => {
      const currentUser = userRef.current;
      if (currentUser) {
        try {
          const { addedCount, updatedCount } = await upsertCloudEntriesBatch(
            currentUser.uid,
            entriesRef.current,
            parsedEntries.map((e) => ({
              id: e.id,
              kana: e.kana,
              romaji: e.romaji,
              meaning: e.meaning,
              usageContext: e.usageContext,
              exampleJapanese: e.exampleJapanese,
              exampleEnglish: e.exampleEnglish,
              week: e.week,
              category: e.category,
              mastery: e.mastery,
            }))
          );
          showTransientStatus(`Imported ${addedCount} new, ${updatedCount} updated to cloud notebook`);
        } catch (err) {
          reportCloudError(err);
        }
      } else {
        setEntries((prev) => {
          const { merged, addedCount, updatedCount } = mergeImportedEntries(prev, parsedEntries);
          saveGuestEntries(merged);
          showTransientStatus(`Imported ${addedCount} new, ${updatedCount} updated`);
          return merged;
        });
      }
    },
    [reportCloudError, showTransientStatus]
  );

  const handleLoadStarterWords = useCallback(async () => {
    const starters = createStarterEntries();
    const currentUser = userRef.current;
    if (currentUser) {
      try {
        await upsertCloudEntriesBatch(
          currentUser.uid,
          entriesRef.current,
          starters.map((s) => ({ ...s }))
        );
      } catch (err) {
        reportCloudError(err);
        return;
      }
    } else {
      setEntries(starters);
      saveGuestEntries(starters);
    }
    showTransientStatus(`Loaded ${starters.length} starter words`);
  }, [reportCloudError, showTransientStatus]);

  const handleResetAllFilters = useCallback(() => {
    setSearchInput('');
    setSelectFilters(INITIAL_SELECT_FILTERS);
  }, []);

  const handleSelectView = useCallback((v: ActiveView) => {
    stopAllAudio();
    playingAudioIdRef.current = null;
    setPlayingAudioId(null);
    setLoadingAudioId(null);
    setActiveView(v);
  }, []);

  return (
    <div id="top" className="min-h-screen flex flex-col bg-[#121315] text-[#ECEAE4]">
      <TopBar
        activeView={activeView}
        onSelectView={handleSelectView}
        user={user}
        authLoading={authLoading}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
      />

      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-4 sm:py-5 space-y-4">
        {cloudError && (
          <div
            role="alert"
            className="bg-[#2A1D1F] border border-[#5C3036] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="space-y-1 min-w-0">
              <p className="text-sm font-medium text-[#F5C2C0]">{cloudError.message}</p>
              {cloudError.detail && (
                <p className="text-xs text-[#C79A98] font-mono break-all">{cloudError.detail}</p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {user && (
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#5C3036] hover:bg-[#703B42] text-white cursor-pointer"
                >
                  Sign Out (Local Mode)
                </button>
              )}
              <button
                type="button"
                onClick={() => setCloudError(null)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#5C3036] text-[#F5C2C0] hover:bg-[#3A2528] cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}
        {activeView === 'notes' ? (
          <>
            <StudyToolbar
              entries={entries}
              searchInput={searchInput}
              onSearchInputChange={setSearchInput}
              filters={selectFilters}
              onFiltersChange={setSelectFilters}
              onResetAllFilters={handleResetAllFilters}
              weeks={weeks}
              categories={categories}
              totalCount={entries.length}
              filteredCount={filteredEntries.length}
              weakCount={weakCount}
              masteredCount={masteredCount}
              hideRomaji={hideRomaji}
              onToggleHideRomaji={() => setHideRomaji((prev) => !prev)}
              studyMode={studyMode}
              onToggleStudyMode={() => setStudyMode((prev) => !prev)}
              onImportEntries={handleImportParsedEntries}
              onNotify={showTransientStatus}
              user={user}
              syncStatusMessage={statusMessage}
            />

            <NotesView
              entries={filteredEntries}
              totalEntriesCount={entries.length}
              hideRomaji={hideRomaji}
              studyMode={studyMode}
              playingAudioId={playingAudioId}
              loadingAudioId={loadingAudioId}
              onPlayAudio={handlePlayAudio}
              onCycleMastery={handleCycleMastery}
              onEditEntry={setEditingEntry}
              onDeleteEntry={setDeletingEntry}
              onResetFilters={handleResetAllFilters}
              onLoadStarterWords={() => void handleLoadStarterWords()}
            />
          </>
        ) : (
          <Suspense
            fallback={
              <section className="max-w-2xl mx-auto bg-[#1A1C1F] border border-[#2B2E34] rounded-xl p-10 text-center">
                <p className="text-sm text-[#9E9B93]">Loading flashcards...</p>
              </section>
            }
          >
            <FlashcardView
              entries={filteredEntries}
              hideRomaji={hideRomaji}
              onToggleHideRomaji={() => setHideRomaji((prev) => !prev)}
              playingAudioId={playingAudioId}
              loadingAudioId={loadingAudioId}
              onPlayAudio={handlePlayAudio}
              onSetMastery={(id, mastery) => void handleSetMastery(id, mastery)}
              onBackToNotes={() => handleSelectView('notes')}
              filterSummary={filterSummary}
            />
          </Suspense>
        )}
      </main>

      <footer className="border-t border-[#2B2E34] py-4 px-4 sm:px-6">
        <div className="max-w-[1200px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#8E8B82]">
          <span>Kotoba · Weekly Japanese Class Notes &amp; Active Recall</span>
          <span>
            Tip: Use Hide Romaji to train Kana reading, or Listening Mode in Flashcards.
          </span>
        </div>
      </footer>

      {/* Modals */}
      <EditEntryModal
        entry={editingEntry}
        onClose={() => setEditingEntry(null)}
        onSave={handleUpdateEntry}
      />

      <ConfirmDialog
        open={Boolean(deletingEntry)}
        title="Delete vocabulary entry?"
        description={
          deletingEntry
            ? `Remove "${deletingEntry.kana}" (${deletingEntry.meaning}) from your notebook? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete Entry"
        onCancel={() => setDeletingEntry(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
