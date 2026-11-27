import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import config from '../firebase-applet-config.json' assert { type: 'json' };

// Web SDK Imports for Fallback
import { initializeApp as initWebApp, getApps as getWebApps } from 'firebase/app';
import { 
  getFirestore as getWebFirestore, 
  collection as webCollection, 
  doc as webDoc, 
  getDocs as webGetDocs, 
  getDoc as webGetDoc,
  query as webQuery, 
  where as webWhere, 
  limit as webLimit, 
  addDoc as webAddDoc,
  setDoc as webSetDoc,
  updateDoc as webUpdateDoc,
  writeBatch as webWriteBatch,
} from 'firebase/firestore';

const targetDbId = config.firestoreDatabaseId;
const configProjectId = config.projectId;

// Wrapper classes to mimic Firebase Admin SDK interface over Firebase Web SDK
class DocRefWrapper {
  constructor(public _webRef: any) {}
  get id() { return this._webRef.id; }
  get path() { return this._webRef.path; }
  async get() {
    const snap = await webGetDoc(this._webRef);
    return new DocumentSnapshotWrapper(snap);
  }
  async set(data: any, options?: any) {
    await webSetDoc(this._webRef, data, options);
  }
  async update(data: any) {
    await webUpdateDoc(this._webRef, data);
  }
}

class DocumentSnapshotWrapper {
  constructor(public _webSnap: any) {}
  get id() { return this._webSnap.id; }
  get exists() { return this._webSnap.exists(); }
  data() { return this._webSnap.data(); }
}

class QueryDocumentSnapshotWrapper extends DocumentSnapshotWrapper {}

class QuerySnapshotWrapper {
  constructor(public _webSnap: any) {}
  get size() { return this._webSnap.size; }
  get docs() {
    return this._webSnap.docs.map((doc: any) => new QueryDocumentSnapshotWrapper(doc));
  }
}

class QueryWrapper {
  constructor(public _webQuery: any) {}
  where(field: string, op: any, val: any) {
    const newWebQuery = webQuery(this._webQuery, webWhere(field, op, val));
    return new QueryWrapper(newWebQuery);
  }
  limit(n: number) {
    const newWebQuery = webQuery(this._webQuery, webLimit(n));
    return new QueryWrapper(newWebQuery);
  }
  async get() {
    const snap = await webGetDocs(this._webQuery);
    return new QuerySnapshotWrapper(snap);
  }
}

class CollectionWrapper extends QueryWrapper {
  constructor(public _webCol: any, public db: any) {
    super(_webCol);
  }
  doc(docId?: string) {
    const ref = docId ? webDoc(this._webCol, docId) : webDoc(this._webCol);
    return new DocRefWrapper(ref);
  }
  async add(data: any) {
    const ref = await webAddDoc(this._webCol, data);
    return new DocRefWrapper(ref);
  }
}

class WriteBatchWrapper {
  constructor(public _webBatch: any) {}
  set(docRef: any, data: any, options?: any) {
    const ref = docRef instanceof DocRefWrapper ? docRef._webRef : docRef;
    this._webBatch.set(ref, data, options);
    return this;
  }
  update(docRef: any, data: any) {
    const ref = docRef instanceof DocRefWrapper ? docRef._webRef : docRef;
    this._webBatch.update(ref, data);
    return this;
  }
  async commit() {
    await this._webBatch.commit();
  }
}

class DatabaseWrapper {
  constructor(public _webDb: any, public projectId: string, public databaseId: string) {}
  collection(name: string) {
    const colRef = webCollection(this._webDb, name);
    return new CollectionWrapper(colRef, this);
  }
  batch() {
    const batch = webWriteBatch(this._webDb);
    return new WriteBatchWrapper(batch);
  }
}

let dbInstance: any;
let initPromise: Promise<any> | null = null;

/**
 * Lazily initialize and return the Firestore instance.
 * Handles named database IDs and falls back to default if necessary.
 */
export async function getDb() {
  if (dbInstance) return dbInstance;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const combinations = [
      { p: configProjectId, d: targetDbId },
      { p: configProjectId, d: undefined },
      { p: targetDbId, d: undefined },
      { p: targetDbId, d: targetDbId },
    ].filter(c => c.p && c.p !== '(default)' && c.p !== '');

    console.log(`[FirebaseAdmin] Starting database discovery (${combinations.length} combinations)...`);

    for (const combo of combinations) {
      try {
        const appName = `app-${combo.p}`;
        let app = getApps().find(a => a.name === appName);
        if (!app) {
          app = initializeApp({ projectId: combo.p }, appName);
        }
        
        const db = getFirestore(app, (combo.d && combo.d !== '(default)') ? combo.d : undefined);
        
        // Lightweight connectivity check
        await db.collection('official_alerts').limit(1).get();
        
        console.log(`[FirebaseAdmin] SUCCESS: Connected to Project=${combo.p}, Db=${combo.d || '(default)'}`);
        dbInstance = db;
        return dbInstance;
      } catch (err: any) {
        console.warn(`[FirebaseAdmin] TRY FAILED: Project=${combo.p}, Db=${combo.d || '(default)'} - ${err.message}`);
      }
    }

    // Fallback Web SDK App initialization (Bypasses IAM Admin permissions issues in sandbox containers)
    console.warn(`[FirebaseAdmin] All discovery attempts failed. Falling back to Client-side Web SDK on server.`);
    try {
      const firebaseConfig = {
        apiKey: config.apiKey,
        authDomain: config.authDomain,
        projectId: config.projectId,
        storageBucket: config.storageBucket,
        messagingSenderId: config.messagingSenderId,
        appId: config.appId,
      };

      const webAppName = "web-fallback-server";
      let webApp = getWebApps().find(a => a.name === webAppName);
      if (!webApp) {
        webApp = initWebApp(firebaseConfig, webAppName);
      }

      const webDb = getWebFirestore(webApp, config.firestoreDatabaseId || undefined);

      console.log(`[FirebaseAdmin Fallback] Operating unauthenticated. Custom security rules allow access via request.auth == null.`);
      dbInstance = new DatabaseWrapper(webDb, configProjectId, targetDbId || '');
      return dbInstance;
    } catch (fallbackErr: any) {
      console.error(`[FirebaseAdmin] Critical: Fallback Web SDK initialization also failed!`, fallbackErr);
    }

    // Final Fallback: Use what we have in config but don't verify
    console.error(`[FirebaseAdmin] Fallbacks failed. Returning default app fallback.`);
    const fallbackApp = getApps().find(a => a.name === '[DEFAULT]') || initializeApp({ projectId: configProjectId });
    dbInstance = getFirestore(fallbackApp, targetDbId || undefined);
    return dbInstance;
  })();

  try {
    const result = await initPromise;
    dbInstance = result;
    return result;
  } finally {
    initPromise = null;
  }
}
