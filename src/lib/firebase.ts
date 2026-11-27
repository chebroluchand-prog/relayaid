import { initializeApp } from "firebase/app";
import { 
  initializeFirestore, 
  persistentLocalCache, 
  persistentMultipleTabManager 
} from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { getStorage } from "firebase/storage";
import config from "../../firebase-applet-config.json";

const firebaseConfig = {
  apiKey: config.apiKey,
  authDomain: config.authDomain,
  projectId: config.projectId,
  storageBucket: config.storageBucket,
  messagingSenderId: config.messagingSenderId,
  appId: config.appId,
};

const app = initializeApp(firebaseConfig);

// Initialize Firestore with multi-tab offline persistence enabled
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager()
  })
}, config.firestoreDatabaseId || undefined);

export const auth = getAuth(app);
export const storage = getStorage(app);

export interface FirestoreErrorInfo {
  error: 'PERMISSION_DENIED';
  path: string;
  operation: 'read' | 'write' | 'create' | 'update' | 'delete';
  authInfo: {
    userId: string | null;
    email: string | null;
    emailVerified: boolean | null;
  };
}

export function handleFirestoreError(err: any, path: string, operation: 'read' | 'write' | 'create' | 'update' | 'delete'): never {
  const isPermissionDenied = err?.code === 'permission-denied' || 
                             err?.message?.includes('permission-denied') || 
                             err?.message?.includes('Missing or insufficient permissions') ||
                             err?.message?.includes('PERMISSION_DENIED');
  
  if (isPermissionDenied) {
    const errorInfo: FirestoreErrorInfo = {
      error: 'PERMISSION_DENIED',
      path,
      operation,
      authInfo: {
        userId: auth?.currentUser?.uid || null,
        email: auth?.currentUser?.email || null,
        emailVerified: auth?.currentUser?.emailVerified || null,
      },
    };
    const newErr = new Error(JSON.stringify(errorInfo));
    (newErr as any).code = 'permission-denied';
    throw newErr;
  }
  throw err;
}
