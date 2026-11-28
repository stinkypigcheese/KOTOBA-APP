import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  createStarterEntries,
  FIELD_LIMITS,
  type KotobaDraft,
  type KotobaEntry,
  type MasteryLevel,
} from '../types/kotoba';
import {
  clampString,
  generateEntryId,
  isValidEntryId,
  isValidMastery,
  sanitizeKotobaDraft,
} from '../utils/kotobaLogic';

const GUEST_STORAGE_KEY = 'kotoba_guest_entries_v1';
const GUEST_SEEDED_KEY = 'kotoba_guest_seeded_v1';
const CLOUD_SEEDED_PREFIX = 'kotoba_cloud_seeded_v1_';
const CLOUD_CACHE_PREFIX = 'kotoba_cloud_cache_v1_';
const LAST_UID_KEY = 'kotoba_last_uid_v1';

export function loadGuestEntries(): KotobaEntry[] {
  try {
    const raw = window.localStorage.getItem(GUEST_STORAGE_KEY);
    const seeded = window.localStorage.getItem(GUEST_SEEDED_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        return parsed as KotobaEntry[];
      }
    }
    if (!seeded) {
      const starters = createStarterEntries();
      saveGuestEntries(starters);
      window.localStorage.setItem(GUEST_SEEDED_KEY, '1');
      return starters;
    }
    return [];
  } catch {
    return createStarterEntries();
  }
}

export function saveGuestEntries(entries: KotobaEntry[]): void {
  try {
    window.localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(entries));
    window.localStorage.setItem(GUEST_SEEDED_KEY, '1');
  } catch {
    // Ignore storage quota errors in restricted browsing contexts
  }
}

export function setLastSignedInUid(uid: string): void {
  try {
    window.localStorage.setItem(LAST_UID_KEY, uid);
  } catch {
    // ignore
  }
}

export function clearLastSignedInUid(): void {
  try {
    window.localStorage.removeItem(LAST_UID_KEY);
  } catch {
    // ignore
  }
}

export function loadCloudCacheEntries(uid: string): KotobaEntry[] | null {
  try {
    const raw = window.localStorage.getItem(`${CLOUD_CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as KotobaEntry[]) : null;
  } catch {
    return null;
  }
}

export function saveCloudCacheEntries(uid: string, entries: KotobaEntry[]): void {
  try {
    window.localStorage.setItem(`${CLOUD_CACHE_PREFIX}${uid}`, JSON.stringify(entries));
  } catch {
    // ignore quota errors
  }
}

/**
 * Synchronously loads the best immediately available cached vocabulary on frame 0
 * (last signed-in user's snapshot cache if available, otherwise local guest entries)
 * so the UI never blocks behind a startup loading screen.
 */
export function loadInitialCachedEntries(): KotobaEntry[] {
  try {
    const lastUid = window.localStorage.getItem(LAST_UID_KEY);
    if (lastUid) {
      const cachedCloud = loadCloudCacheEntries(lastUid);
      if (cachedCloud) {
        return cachedCloud;
      }
    }
  } catch {
    // fall through to guest entries
  }
  return loadGuestEntries();
}

function timestampToMs(value: unknown, fallback: number): number {
  if (value instanceof Timestamp) {
    return value.toMillis();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  return fallback;
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const displayName = clampString(user.displayName || '', FIELD_LIMITS.displayNameMax);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingName = typeof snap.data().displayName === 'string' ? snap.data().displayName : '';
      if (existingName !== displayName) {
        await updateDoc(ref, {
          displayName,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserEntries(
  uid: string,
  onEntries: (entries: KotobaEntry[], meta: { fromCache: boolean }) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const collectionPath = `users/${uid}/entries`;
  const q = query(collection(db, 'users', uid, 'entries'), where('ownerId', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const now = Date.now();
      const entries: KotobaEntry[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: typeof d.id === 'string' ? d.id : docSnap.id,
          ownerId: typeof d.ownerId === 'string' ? d.ownerId : uid,
          kana: typeof d.kana === 'string' ? d.kana : '',
          romaji: typeof d.romaji === 'string' ? d.romaji : '',
          meaning: typeof d.meaning === 'string' ? d.meaning : '',
          usageContext: typeof d.usageContext === 'string' ? d.usageContext : '',
          exampleJapanese: typeof d.exampleJapanese === 'string' ? d.exampleJapanese : '',
          exampleEnglish: typeof d.exampleEnglish === 'string' ? d.exampleEnglish : '',
          week: typeof d.week === 'string' ? d.week : 'Week 1',
          category: typeof d.category === 'string' ? d.category : 'Greetings',
          mastery: isValidMastery(d.mastery) ? d.mastery : 'New',
          createdAtMs: timestampToMs(d.createdAt, now),
          updatedAtMs: timestampToMs(d.updatedAt, now),
        };
      });

      entries.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onEntries(entries, { fromCache: snapshot.metadata.fromCache });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, collectionPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function hasSeededCloudForUser(uid: string): boolean {
  try {
    return window.localStorage.getItem(`${CLOUD_SEEDED_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
}

export function markSeededCloudForUser(uid: string): void {
  try {
    window.localStorage.setItem(`${CLOUD_SEEDED_PREFIX}${uid}`, '1');
  } catch {
    // ignore
  }
}

function buildCreatePayload(uid: string, entryId: string, draft: KotobaDraft) {
  const clean = sanitizeKotobaDraft(draft);
  return {
    id: entryId,
    ownerId: uid,
    kana: clean.kana,
    romaji: clean.romaji,
    meaning: clean.meaning,
    usageContext: clean.usageContext,
    exampleJapanese: clean.exampleJapanese,
    exampleEnglish: clean.exampleEnglish,
    week: clean.week,
    category: clean.category,
    mastery: clean.mastery ?? 'New',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export async function createCloudEntriesBatch(
  uid: string,
  drafts: Array<KotobaDraft & { id?: string }>
): Promise<void> {
  if (drafts.length === 0) return;
  const basePath = `users/${uid}/entries`;
  try {
    // Firestore writeBatch limit is 500 operations per batch
    for (let i = 0; i < drafts.length; i += 400) {
      const chunk = drafts.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const entryId = item.id && isValidEntryId(item.id) ? item.id : generateEntryId();
        const ref = doc(db, 'users', uid, 'entries', entryId);
        batch.set(ref, buildCreatePayload(uid, entryId, item));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, basePath);
  }
}

export async function upsertCloudEntriesBatch(
  uid: string,
  existingEntries: KotobaEntry[],
  incomingEntries: Array<KotobaDraft & { id?: string }>
): Promise<{ addedCount: number; updatedCount: number }> {
  if (incomingEntries.length === 0) return { addedCount: 0, updatedCount: 0 };
  const basePath = `users/${uid}/entries`;

  const existingById = new Map<string, KotobaEntry>();
  const existingByKana = new Map<string, string>();
  for (const e of existingEntries) {
    existingById.set(e.id, e);
    existingByKana.set(e.kana.trim().toLowerCase(), e.id);
  }

  let addedCount = 0;
  let updatedCount = 0;

  try {
    for (let i = 0; i < incomingEntries.length; i += 400) {
      const chunk = incomingEntries.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const clean = sanitizeKotobaDraft(item);
        const kanaKey = clean.kana.trim().toLowerCase();
        const matchedId =
          item.id && existingById.has(item.id) ? item.id : existingByKana.get(kanaKey);

        if (matchedId && existingById.has(matchedId)) {
          // Existing doc: use update() so immutable createdAt / id / ownerId pass Firestore rules
          const ref = doc(db, 'users', uid, 'entries', matchedId);
          batch.update(ref, {
            kana: clean.kana,
            romaji: clean.romaji,
            meaning: clean.meaning,
            usageContext: clean.usageContext,
            exampleJapanese: clean.exampleJapanese,
            exampleEnglish: clean.exampleEnglish,
            week: clean.week,
            category: clean.category,
            mastery: clean.mastery ?? existingById.get(matchedId)!.mastery,
            updatedAt: serverTimestamp(),
          });
          updatedCount += 1;
        } else {
          const entryId =
            item.id && isValidEntryId(item.id) && !existingById.has(item.id)
              ? item.id
              : generateEntryId();
          const ref = doc(db, 'users', uid, 'entries', entryId);
          batch.set(ref, buildCreatePayload(uid, entryId, clean));
          existingByKana.set(kanaKey, entryId);
          addedCount += 1;
        }
      }
      await batch.commit();
    }
    return { addedCount, updatedCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, basePath);
  }
}

export async function updateCloudEntry(
  uid: string,
  entryId: string,
  draft: KotobaDraft
): Promise<void> {
  const path = `users/${uid}/entries/${entryId}`;
  const clean = sanitizeKotobaDraft(draft);
  try {
    await updateDoc(doc(db, 'users', uid, 'entries', entryId), {
      kana: clean.kana,
      romaji: clean.romaji,
      meaning: clean.meaning,
      usageContext: clean.usageContext,
      exampleJapanese: clean.exampleJapanese,
      exampleEnglish: clean.exampleEnglish,
      week: clean.week,
      category: clean.category,
      mastery: clean.mastery ?? 'New',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCloudMastery(
  uid: string,
  entryId: string,
  mastery: MasteryLevel
): Promise<void> {
  const path = `users/${uid}/entries/${entryId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'entries', entryId), {
      mastery,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudEntry(uid: string, entryId: string): Promise<void> {
  const path = `users/${uid}/entries/${entryId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'entries', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
