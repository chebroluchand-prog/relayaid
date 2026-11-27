import React, { createContext, useContext, useEffect, useState } from 'react';
import { 
  GoogleAuthProvider, 
  signInWithPopup, 
  signOut, 
  onAuthStateChanged, 
  User as FirebaseUser 
} from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError } from './firebase';
import { Responder } from '../types';

export type UserRole = 'citizen' | 'responder' | 'ops';

interface AuthContextType {
  user: FirebaseUser | null;
  role: UserRole | null;
  loading: boolean;
  signIn: () => Promise<void>;
  logout: () => Promise<void>;
  changeRole: (newRole: UserRole) => Promise<void>;
  updateResponderProfile: (data: Partial<Responder>) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [role, setRole] = useState<UserRole | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        try {
          const userDocRef = doc(db, 'users', currentUser.uid);
          const userDocSnap = await getDoc(userDocRef);
          
          if (userDocSnap.exists()) {
            setRole(userDocSnap.data().role as UserRole);
          } else {
            // First-time login: default to citizen role
            const defaultRole: UserRole = 'citizen';
            await setDoc(userDocRef, {
              name: currentUser.displayName || 'Anonymous',
              email: currentUser.email || '',
              role: defaultRole
            });
            setRole(defaultRole);
          }
        } catch (error) {
          console.error("Error reading/writing user role document:", error);
          // Graceful fallback to citizen in case of client indexing latency
          setRole('citizen');
        }
      } else {
        setRole(null);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const signIn = async () => {
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error("Sign-in failed:", error);
    }
  };

  const logout = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error("Sign-out failed:", error);
    }
  };

  const changeRole = async (newRole: UserRole) => {
    if (!user) return;
    try {
      const userDocRef = doc(db, 'users', user.uid);
      await setDoc(userDocRef, {
        name: user.displayName || 'Anonymous',
        email: user.email || '',
        role: newRole
      }, { merge: true });
      
      setRole(newRole);

      // If switching to responder, ensure they have a responder profile so they can be assigned
      if (newRole === 'responder') {
        const responderDocRef = doc(db, 'responders', user.uid);
        const responderSnap = await getDoc(responderDocRef);
        if (!responderSnap.exists()) {
          await setDoc(responderDocRef, {
            name: user.displayName || 'Verified Responder',
            responderType: 'individual',
            skills: ['food', 'medicine', 'rescue', 'shelter', 'other'],
            available: true,
            trustScore: 98,
            lat: 17.3850 + (Math.random() - 0.5) * 0.05, // Near Hyderabad
            lng: 78.4867 + (Math.random() - 0.5) * 0.05,
            email: user.email || '',
            phone: user.phoneNumber || '+91 98480 22338',
            completedTasks: 0,
            onboarded: false
          });
        }
      }
    } catch (error) {
      handleFirestoreError(error, `users/${user.uid}`, 'update');
    }
  };

  const updateResponderProfile = async (data: Partial<Responder>) => {
    if (!user || role !== 'responder') return;
    try {
      const responderDocRef = doc(db, 'responders', user.uid);
      await setDoc(responderDocRef, data, { merge: true });
    } catch (error) {
      handleFirestoreError(error, `responders/${user.uid}`, 'update');
    }
  };

  return (
    <AuthContext.Provider value={{ user, role, loading, signIn, logout, changeRole, updateResponderProfile }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
