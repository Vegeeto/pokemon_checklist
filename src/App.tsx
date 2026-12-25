import { useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, type User } from 'firebase/auth';
import { LogIn } from 'lucide-react';
import { auth, googleProvider } from './firebase';
import { ChecklistPage } from './components/ChecklistPage';

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => onAuthStateChanged(auth, setUser), []);

  if (user) return <ChecklistPage key={user.uid} user={user} />;

  const signIn = async () => {
    setError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-slate-950 p-6 text-center text-white">
      <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" className="size-28" />
      <h1 className="text-3xl font-bold">Pokémon Go Dex</h1>
      {user === undefined ? (
        <p role="status" className="text-slate-400">Loading…</p>
      ) : (
        <button onClick={signIn} className="flex items-center gap-3 rounded-2xl bg-white px-8 py-4 font-bold text-slate-950 hover:bg-slate-200">
          <LogIn className="size-5" /> Sign in with Google
        </button>
      )}
      {error && <p role="alert" className="max-w-md text-sm text-red-400">Could not sign in: {error}</p>}
    </main>
  );
}
