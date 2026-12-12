import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, getRedirectResult, signInWithRedirect, signOut } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { ClubState, LeaderboardEntry } from '../types/game';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
    return false;
  }
}

export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return signInWithRedirect(auth, provider);
}

export async function consumeGoogleRedirectResult() {
  return getRedirectResult(auth);
}

export async function signOutUser() {
  return signOut(auth);
}

function sanitizeClubPayload(uid: string, state: ClubState) {
  return {
    ownerId: uid,
    clubName: state.clubName.slice(0, 40) || 'World Cup FC',
    favoriteNation: /^[A-Z]{2,4}$/.test(state.favoriteNation) ? state.favoriteNation : 'JPN',
    coins: Math.max(0, Math.min(100000000, Math.floor(state.coins))),
    gems: Math.max(0, Math.min(10000000, Math.floor(state.gems))),
    formation: state.formation,
    graphicsQuality: state.graphicsQuality,
    activeBallId: state.activeBallId.slice(0, 48),
    unlockedCelebrations: state.unlockedCelebrations.slice(0, 30),
    unlockedBalls: state.unlockedBalls.slice(0, 20),
    ownedPlayers: state.ownedPlayers.slice(0, 80),
    lineupIds: state.lineupIds.slice(0, 11),
    completedMissions: state.completedMissions.slice(0, 30),
    elo: Math.max(0, Math.min(10000, Math.round(state.elo))),
    wins: Math.max(0, Math.floor(state.wins)),
    draws: Math.max(0, Math.floor(state.draws)),
    losses: Math.max(0, Math.floor(state.losses)),
    titles: Math.max(0, Math.floor(state.titles)),
    goalsFor: Math.max(0, Math.floor(state.goalsFor)),
  };
}

export async function loadClubProfile(uid: string): Promise<ClubState | null> {
  const path = `clubs/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'clubs', uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      clubName: data.clubName,
      favoriteNation: data.favoriteNation,
      coins: data.coins,
      gems: data.gems,
      formation: data.formation,
      graphicsQuality: data.graphicsQuality,
      activeBallId: data.activeBallId,
      unlockedCelebrations: data.unlockedCelebrations,
      unlockedBalls: data.unlockedBalls,
      ownedPlayers: data.ownedPlayers,
      lineupIds: data.lineupIds,
      completedMissions: data.completedMissions,
      elo: data.elo,
      wins: data.wins,
      draws: data.draws,
      losses: data.losses,
      titles: data.titles,
      goalsFor: data.goalsFor,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveClubProfile(uid: string, state: ClubState): Promise<void> {
  const path = `clubs/${uid}`;
  const docRef = doc(db, 'clubs', uid);
  try {
    const existing = await getDoc(docRef);
    const payload = sanitizeClubPayload(uid, state);
    if (!existing.exists()) {
      await setDoc(docRef, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        docRef,
        {
          ...payload,
          createdAt: existing.data().createdAt,
          updatedAt: serverTimestamp(),
        },
        { merge: false }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncLeaderboardEntry(uid: string, state: ClubState, squadRating: number): Promise<void> {
  const path = `leaderboard/${uid}`;
  const docRef = doc(db, 'leaderboard', uid);
  try {
    const existing = await getDoc(docRef);
    const base = {
      ownerId: uid,
      clubName: state.clubName.slice(0, 40) || 'World Cup FC',
      nationCode: /^[A-Z]{2,4}$/.test(state.favoriteNation) ? state.favoriteNation : 'JPN',
      isPublic: true,
      elo: Math.max(0, Math.min(10000, Math.round(state.elo))),
      wins: Math.max(0, Math.floor(state.wins)),
      draws: Math.max(0, Math.floor(state.draws)),
      losses: Math.max(0, Math.floor(state.losses)),
      titles: Math.max(0, Math.floor(state.titles)),
      goalsFor: Math.max(0, Math.floor(state.goalsFor)),
      squadRating: Math.max(40, Math.min(100, Math.round(squadRating))),
    };
    if (!existing.exists()) {
      await setDoc(docRef, {
        ...base,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        docRef,
        {
          ...base,
          createdAt: existing.data().createdAt,
          updatedAt: serverTimestamp(),
        },
        { merge: false }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchGlobalLeaderboard(): Promise<LeaderboardEntry[]> {
  const path = 'leaderboard';
  try {
    const q = query(
      collection(db, path),
      where('isPublic', '==', true),
      orderBy('elo', 'desc'),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        ownerId: data.ownerId,
        clubName: data.clubName,
        nationCode: data.nationCode,
        isPublic: Boolean(data.isPublic),
        elo: Number(data.elo) || 1200,
        wins: Number(data.wins) || 0,
        draws: Number(data.draws) || 0,
        losses: Number(data.losses) || 0,
        titles: Number(data.titles) || 0,
        goalsFor: Number(data.goalsFor) || 0,
        squadRating: Number(data.squadRating) || 78,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
