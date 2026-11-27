import { readFileSync } from 'fs';
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const config = JSON.parse(readFileSync(new URL('./firebase-applet-config.json', import.meta.url), 'utf8'));
const projectId = process.env.FIREBASE_PROJECT_ID || config.projectId;
const databaseId = process.env.FIRESTORE_DATABASE_ID || config.firestoreDatabaseId;

initializeApp({
  credential: applicationDefault(),
  projectId
});

const db = databaseId && databaseId !== '(default)' ? getFirestore(databaseId) : getFirestore();

async function read() {
  try {
    const alerts = await db.collection('official_alerts').get();
    console.log(`Found ${alerts.size} alerts`);
  } catch(e) {
    console.error(e.message);
  }
}
read();
