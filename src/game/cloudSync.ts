import { signInWithPopup, signOut } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import {
  mergeProgressWithCloud,
  sanitizeDeck,
  sanitizeDiscoveredIds,
  sanitizeMatchRecordForCloud,
  sanitizeNickname,
  sanitizeProfileForCloud,
  type CloudMatchRecord,
  type CloudUserProfileData,
  type MatchSummaryInput
} from './cloudSyncModel';
import type { AnimationSpeed, PersistentProgress } from './persistence';
import { normalizeHandSize, type DifficultySetting, type HandSizeOption } from '../shared/protocol';

export async function signInWithGoogleCloud() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutFromCloud(): Promise<void> {
  await signOut(auth);
}

/**
 * Loads the authenticated player's Firestore profile, creates it from local progress
 * if first login, or merges local progress monotonically without losing stats.
 */
export async function loadOrSyncCloudProfile(
  uid: string,
  localProgress: PersistentProgress
): Promise<PersistentProgress> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!snap.exists()) {
    const clean = sanitizeProfileForCloud(localProgress, uid);
    try {
      await setDoc(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
    return {
      ...localProgress,
      ...clean,
      playerId: uid
    };
  }

  const cloudData = snap.data() as Partial<CloudUserProfileData>;
  const { merged, shouldUpdateCloudCounters } = mergeProgressWithCloud(localProgress, cloudData);

  if (shouldUpdateCloudCounters) {
    const cleanMerged = sanitizeProfileForCloud(merged, uid);
    try {
      await updateDoc(ref, {
        xp: cleanMerged.xp,
        discoveredIds: cleanMerged.discoveredIds,
        matchesPlayed: cleanMerged.matchesPlayed,
        matchesWon: cleanMerged.matchesWon,
        totalEvolutions: cleanMerged.totalEvolutions,
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  return {
    ...merged,
    playerId: uid
  };
}

export async function saveProfilePreferencesToCloud(
  uid: string,
  prefs: {
    nickname: string;
    difficultySetting: DifficultySetting;
    animationSpeed: AnimationSpeed;
    handSize: HandSizeOption;
  }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      nickname: sanitizeNickname(prefs.nickname),
      difficultySetting: prefs.difficultySetting,
      animationSpeed: prefs.animationSpeed,
      handSize: normalizeHandSize(prefs.handSize),
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveDeckToCloud(
  uid: string,
  deck: {
    activeDeck: string[];
    deckRuleSize: 30 | 36;
    aiDeckType: 'control' | 'aggro';
  }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      activeDeck: sanitizeDeck(deck.activeDeck),
      deckRuleSize: deck.deckRuleSize === 36 ? 36 : 30,
      aiDeckType: deck.aiDeckType === 'aggro' ? 'aggro' : 'control',
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveDiscoveredCardsToCloud(
  uid: string,
  discoveredIds: string[]
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      discoveredIds: sanitizeDiscoveredIds(discoveredIds),
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Atomically updates player progress counters and appends the immutable match record.
 */
export async function recordMatchAndProgressToCloud(
  uid: string,
  updatedProgress: PersistentProgress,
  summary: MatchSummaryInput
): Promise<void> {
  const profilePath = `users/${uid}`;
  const matchRef = doc(collection(db, 'users', uid, 'matches'));
  const cleanProgress = sanitizeProfileForCloud(updatedProgress, uid);
  const cleanMatch = sanitizeMatchRecordForCloud(summary, uid);

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', uid), {
    xp: cleanProgress.xp,
    discoveredIds: cleanProgress.discoveredIds,
    matchesPlayed: cleanProgress.matchesPlayed,
    matchesWon: cleanProgress.matchesWon,
    totalEvolutions: cleanProgress.totalEvolutions,
    updatedAt: serverTimestamp()
  });
  batch.set(matchRef, {
    ...cleanMatch,
    createdAt: serverTimestamp()
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${profilePath}/matches/${matchRef.id}`);
  }
}

export async function fetchRecentMatchesFromCloud(uid: string): Promise<CloudMatchRecord[]> {
  const path = `users/${uid}/matches`;
  try {
    const q = query(
      collection(db, 'users', uid, 'matches'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const rawTs = data.createdAt as { toMillis?: () => number } | undefined;
      return {
        id: d.id,
        ownerId: String(data.ownerId ?? uid),
        mode: data.mode === 'online' ? 'online' : 'local',
        opponentName: String(data.opponentName ?? 'Oponente'),
        difficulty: (data.difficulty as CloudMatchRecord['difficulty']) ?? 'iniciante',
        result: data.result === 'victory' ? 'victory' : 'defeat',
        turns: Number(data.turns ?? 1),
        playerCoreHp: Number(data.playerCoreHp ?? 0),
        opponentCoreHp: Number(data.opponentCoreHp ?? 0),
        evolutions: Number(data.evolutions ?? 0),
        cardsPlayed: Number(data.cardsPlayed ?? 0),
        damageDealt: Number(data.damageDealt ?? 0),
        creaturesDefeated: Number(data.creaturesDefeated ?? 0),
        handSize: normalizeHandSize(data.handSize),
        xpGained: Number(data.xpGained ?? 0),
        createdAtMs: typeof rawTs?.toMillis === 'function' ? rawTs.toMillis() : Date.now()
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export type { CloudMatchRecord, MatchSummaryInput };
