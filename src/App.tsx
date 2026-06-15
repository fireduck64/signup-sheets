import { useState, useEffect } from "react";
import { onAuthStateChanged, User } from "firebase/auth";
import { doc, getDocFromServer } from "firebase/firestore";
import { motion, AnimatePresence } from "motion/react";
import { auth, db } from "./firebase";
import { Header } from "./components/Header";
import { Dashboard } from "./components/Dashboard";
import { SheetDetail } from "./components/SheetDetail";

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  
  // Custom router state
  const [route, setRoute] = useState<{ path: string; params: { sheetId?: string } }>({ path: "dashboard", params: {} });

  // 1. Listen to Auth State change
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoadingAuth(false);
    });
    return unsubscribe;
  }, []);

  // 2. Validate Firestore connection
  useEffect(() => {
    const testConnection = async () => {
      try {
        await getDocFromServer(doc(db, "test", "connection"));
      } catch (error) {
        if (error instanceof Error && error.message.includes("the client is offline")) {
          console.error("Please check your Firebase configuration.");
        }
      }
    };
    testConnection();
  }, []);

  // 3. Setup client path routing based on URL location hashtag state
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash;
      if (hash.startsWith("#/sheet/")) {
        const sheetId = hash.split("#/sheet/")[1];
        if (sheetId) {
          setRoute({ path: "sheet", params: { sheetId } });
        } else {
          setRoute({ path: "dashboard", params: {} });
        }
      } else {
        setRoute({ path: "dashboard", params: {} });
      }
    };

    window.addEventListener("hashchange", handleHashChange);
    handleHashChange(); // Sync initial load

    return () => window.removeEventListener("hashchange", handleHashChange);
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-neutral-50/50">
      
      {/* Dynamic Header */}
      <Header user={user} loading={loadingAuth} />

      {/* Main Container with smooth fade/slide transitions */}
      <main className="flex-1 w-full flex flex-col">
        <AnimatePresence mode="wait">
          {route.path === "sheet" && route.params.sheetId ? (
            <motion.div
              key={`sheet-${route.params.sheetId}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="flex-1 flex flex-col"
            >
              <SheetDetail sheetId={route.params.sheetId} user={user} />
            </motion.div>
          ) : (
            <motion.div
              key="dashboard"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="flex-1 flex flex-col"
            >
              <Dashboard user={user} loadingAuth={loadingAuth} />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Tidy visual footer */}
      <footer className="border-t border-neutral-200 py-6 mt-12 bg-white text-center text-xs text-neutral-400">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row justify-between items-center gap-3">
          <span className="font-medium text-neutral-500">
            &copy; 2026 Signup Sheets. Organizers & volunteers connected seamlessly.
          </span>
          <span className="text-neutral-400">
            A secure & lightweight coordinator tool.
          </span>
        </div>
      </footer>
    </div>
  );
}

