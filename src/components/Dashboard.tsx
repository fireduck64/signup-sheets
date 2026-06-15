import React, { useState, useEffect } from "react";
import { User } from "firebase/auth";
import {
  collection,
  doc,
  setDoc,
  writeBatch,
  serverTimestamp,
  getDoc,
  getDocs,
  query,
  where,
  onSnapshot
} from "firebase/firestore";
import { Plus, Archive, ExternalLink, Calendar, User as UserIcon, Loader2, ListPlus, Trash2, ChevronRight } from "lucide-react";
import { db, handleFirestoreError, OperationType } from "../firebase";
import { Sheet, VisitedSheet } from "../types";

interface DashboardProps {
  user: User | null;
  loadingAuth: boolean;
}

export const Dashboard: React.FC<DashboardProps> = ({ user, loadingAuth }) => {
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [visitedSheets, setVisitedSheets] = useState<VisitedSheet[]>([]);
  const [guestVisitedSheets, setGuestVisitedSheets] = useState<any[]>([]);
  const [loadingSheets, setLoadingSheets] = useState(true);
  
  // Create Sheet Form States
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // Toggle archived sheets
  const [showArchived, setShowArchived] = useState(false);

  // Load sheets when auth state is resolved
  useEffect(() => {
    if (loadingAuth) return;

    let unsubscribeOwned: () => void = () => {};
    let unsubscribeVisited: () => void = () => {};

    const loadAllData = async () => {
      setLoadingSheets(true);
      try {
        if (user) {
          // Listen to sheets owned by current user
          const ownedQuery = query(collection(db, "sheets"), where("ownerId", "==", user.uid));
          unsubscribeOwned = onSnapshot(
            ownedQuery,
            (snapshot) => {
              const owned: Sheet[] = [];
              snapshot.forEach((doc) => {
                const data = doc.data() as Omit<Sheet, "id">;
                owned.push({ id: doc.id, ...data });
              });
              
              // Sort by createdAt desc
              owned.sort((a, b) => {
                const timeA = a.createdAt?.seconds || 0;
                const timeB = b.createdAt?.seconds || 0;
                return timeB - timeA;
              });

              setSheets(owned);
              setLoadingSheets(false);
            },
            (err) => {
              handleFirestoreError(err, OperationType.LIST, "sheets");
            }
          );

          // Listen to visited sheets
          const visitedRef = collection(db, "users", user.uid, "visitedSheets");
          unsubscribeVisited = onSnapshot(
            visitedRef,
            (snapshot) => {
              const visited: VisitedSheet[] = [];
              snapshot.forEach((doc) => {
                const data = doc.data() as VisitedSheet;
                visited.push(data);
              });
              
              // Sort by visitedAt desc
              visited.sort((a, b) => {
                const timeA = a.visitedAt?.seconds || 0;
                const timeB = b.visitedAt?.seconds || 0;
                return timeB - timeA;
              });

              setVisitedSheets(visited);
            },
            (err) => {
              handleFirestoreError(err, OperationType.LIST, `users/${user.uid}/visitedSheets`);
            }
          );
        } else {
          // Unauthenticated Guest: Load from Local Storage IDs
          const guestIds = getLocalVisitedSheetIds();
          if (guestIds.length > 0) {
            const tempSheets: any[] = [];
            for (const id of guestIds) {
              try {
                const docSnap = await getDoc(doc(db, "sheets", id));
                if (docSnap.exists()) {
                  tempSheets.push({ id: docSnap.id, ...docSnap.data() });
                }
              } catch (e) {
                console.error("Failed to load local guest sheet detailed metadata", e);
              }
            }
            setGuestVisitedSheets(tempSheets);
          } else {
            setGuestVisitedSheets([]);
          }
          setLoadingSheets(false);
        }
      } catch (err) {
        console.error("Dashboard data load error: ", err);
        setLoadingSheets(false);
      }
    };

    loadAllData();

    return () => {
      unsubscribeOwned();
      unsubscribeVisited();
    };
  }, [user, loadingAuth]);

  // Helper to load guest visited sheet IDs from local storage
  const getLocalVisitedSheetIds = (): string[] => {
    try {
      const list = localStorage.getItem("signup_visited_sheets");
      return list ? JSON.parse(list) : [];
    } catch {
      return [];
    }
  };

  // Check 1 year dynamic archive rule
  const isAutoArchived = (sheet: any): boolean => {
    if (sheet.archived) return true;
    if (!sheet.createdAt) return false;
    const createdMs = sheet.createdAt.seconds 
      ? sheet.createdAt.seconds * 1000 
      : new Date(sheet.createdAt).getTime();
    const oneYearMs = 365 * 24 * 60 * 60 * 1000;
    return Date.now() - createdMs > oneYearMs;
  };

  // Perform quiet back-end auto archival if owner views state
  useEffect(() => {
    if (!user || sheets.length === 0) return;

    sheets.forEach(async (sheet) => {
      // If dynamically expired but not yet flagged in Firestore
      if (!sheet.archived && isAutoArchived(sheet)) {
        try {
          const sheetRef = doc(db, "sheets", sheet.id);
          await setDoc(sheetRef, { 
            archived: true, 
            archivedAt: serverTimestamp() 
          }, { merge: true });
        } catch (e) {
          console.warn("Auto archival update skipped due to missing owner permission or offline", e);
        }
      }
    });
  }, [sheets, user]);

  // Handle Sheet Creation
  const handleCreateSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!title.trim()) return;

    setIsSubmitting(true);
    try {
      const batch = writeBatch(db);
      
      // 1. Generate unique random sheet reference ID (Vite/Firestore standard is cryptographically sound 20 char ID)
      const sheetCollectionRef = collection(db, "sheets");
      const sheetDocRef = doc(sheetCollectionRef);
      const sheetId = sheetDocRef.id;

      const newSheetData = {
        id: sheetId,
        ownerId: user.uid,
        ownerName: user.displayName || "Anonymous Volunteer",
        title: title.trim(),
        description: description.trim(),
        createdAt: serverTimestamp(),
        archived: false
      };

      batch.set(sheetDocRef, newSheetData);

      // 2. Register visited sheets entry for self
      const visitedRef = doc(db, "users", user.uid, "visitedSheets", sheetId);
      batch.set(visitedRef, {
        sheetId: sheetId,
        visitedAt: serverTimestamp(),
        title: title.trim(),
        ownerName: user.displayName || "Anonymous Volunteer"
      });

      await batch.commit();

      // Reset Form State
      setTitle("");
      setDescription("");
      setShowCreateForm(false);

      // Redirect user to newly created sheet
      window.location.hash = `#/sheet/${sheetId}`;
    } catch (err) {
      console.error("Failed to create sheet: ", err);
      handleFirestoreError(err, OperationType.CREATE, "sheets");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Filter sheets into Active vs Archived
  const activeSheets = sheets.filter(s => !isAutoArchived(s));
  const archivedSheets = sheets.filter(s => isAutoArchived(s));

  // Visited filter
  // Exclude owned sheets from visited sheets to avoid duplication
  const ownedSheetIds = new Set(sheets.map(s => s.id));
  const filteredVisited = visitedSheets.filter(vs => !ownedSheetIds.has(vs.sheetId));

  // Guest filtered visited
  const guestActive = guestVisitedSheets.filter(s => !isAutoArchived(s));
  const guestArchived = guestVisitedSheets.filter(s => isAutoArchived(s));

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      
      {/* Introduction Banner */}
      <div className="mb-8 rounded-xl border border-neutral-200 bg-white p-6 sm:p-8" id="promo-card">
        <h1 className="font-display text-2xl font-bold tracking-tight text-neutral-900 sm:text-3xl">
          Event Volunteer Signups, Simplified.
        </h1>
        <p className="mt-2.5 text-sm text-neutral-600 leading-relaxed max-w-2xl">
          Coordinate bake sales, setups, welcome booths, and cleanup schedules. Under one minute creation, instantly shareable unguessable URLs, 
          and effortless tracking for attendees on any device.
        </p>
        
        {!user && !loadingAuth && (
          <div className="mt-5 border-t border-neutral-100 pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <span className="text-xs text-neutral-500">
              Note: Unauthenticated users can view and list sheets via unguessable links. Sign in with Google to create and control sheets.
            </span>
          </div>
        )}
      </div>

      {/* Main Content Layout */}
      {loadingSheets || loadingAuth ? (
        <div className="flex h-32 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-neutral-400" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
          
          {/* Left Column: List sheets */}
          <div className="md:col-span-2 space-y-6">
            
            {/* Owned Sheets Section */}
            {user && (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-neutral-200 pb-2">
                  <h2 className="font-display font-semibold text-neutral-900 text-base">
                    My Signup Sheets
                  </h2>
                  <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-medium text-neutral-700">
                    {activeSheets.length} active
                  </span>
                </div>

                {activeSheets.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-neutral-200 bg-neutral-50/50 p-6 text-center">
                    <p className="text-sm text-neutral-500">
                      You haven't created any signup sheets yet.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowCreateForm(true)}
                      className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-950 hover:underline"
                    >
                      Create your first sheet &rarr;
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {activeSheets.map((sheet) => (
                      <a
                        key={sheet.id}
                        href={`#/sheet/${sheet.id}`}
                        className="group flex flex-col justify-between rounded-lg border border-neutral-200 bg-white p-4 text-left shadow-2xs hover:border-neutral-900 transition active:scale-99"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-semibold text-neutral-900 line-clamp-1 group-hover:text-neutral-950 text-sm">
                              {sheet.title}
                            </span>
                            <ChevronRight className="h-4 w-4 shrink-0 text-neutral-400 group-hover:translate-x-0.5 transition-transform" />
                          </div>
                          {sheet.description && (
                            <p className="mt-1 text-xs text-neutral-500 line-clamp-2 leading-relaxed">
                              {sheet.description}
                            </p>
                          )}
                        </div>
                        <div className="mt-4 flex items-center justify-between border-t border-neutral-50 pt-2.5 text-[11px] text-neutral-400">
                          <span className="flex items-center gap-1">
                            <UserIcon className="h-3 w-3" /> Me
                          </span>
                          <span className="flex items-center gap-1">
                            <Calendar className="h-3 w-3" />
                            {sheet.createdAt?.seconds 
                              ? new Date(sheet.createdAt.seconds * 1000).toLocaleDateString() 
                              : "Recently"}
                          </span>
                        </div>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Participated / Visited Sheets Section */}
            {user && filteredVisited.length > 0 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-neutral-200 pb-2">
                  <h2 className="font-display font-semibold text-neutral-900 text-base">
                    Sheets I've Visited
                  </h2>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {filteredVisited
                    .filter(vs => !showArchived ? true : true) // visited sheets list
                    .map((vs) => (
                      <a
                        key={vs.sheetId}
                        href={`#/sheet/${vs.sheetId}`}
                        className="group flex flex-col justify-between rounded-lg border border-neutral-200 bg-white p-4 text-left shadow-2xs hover:border-neutral-900 transition active:scale-99"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-semibold text-neutral-900 line-clamp-1 text-sm">
                              {vs.title}
                            </span>
                            <ChevronRight className="h-4 w-4 shrink-0 text-neutral-400 group-hover:translate-x-0.5 transition-transform" />
                          </div>
                          <p className="mt-1 text-xs text-neutral-500">
                            By {vs.ownerName}
                          </p>
                        </div>
                        <div className="mt-4 flex items-center justify-between border-t border-neutral-50 pt-2.5 text-[11px] text-neutral-400">
                          <span className="flex items-center gap-1">
                            Visited
                          </span>
                          <span>
                            {vs.visitedAt?.seconds 
                              ? new Date(vs.visitedAt.seconds * 1000).toLocaleDateString() 
                              : "Recently"}
                          </span>
                        </div>
                      </a>
                    ))}
                </div>
              </div>
            )}

            {/* Guest/Anonymous Cache Section */}
            {!user && (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-neutral-200 pb-2">
                  <h2 className="font-display font-semibold text-neutral-900 text-base">
                    Sheets Visited on this Device
                  </h2>
                  <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-semibold text-neutral-700">
                    {guestActive.length} active
                  </span>
                </div>

                {guestActive.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-neutral-200 bg-neutral-50/50 p-6 text-center">
                    <p className="text-sm text-neutral-500">
                      No recently viewed sheets found on this device.
                    </p>
                    <p className="text-xs text-neutral-400 mt-1 max-w-sm mx-auto">
                      Sheets you visit using direct invite URLs will automatically register here so you won't lose them!
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {guestActive.map((sheet) => (
                      <a
                        key={sheet.id}
                        href={`#/sheet/${sheet.id}`}
                        className="group flex flex-col justify-between rounded-lg border border-neutral-200 bg-white p-4 hover:border-neutral-900 transition active:scale-99"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-1">
                            <span className="font-semibold text-neutral-900 line-clamp-1 text-sm">
                              {sheet.title}
                            </span>
                            <ChevronRight className="h-4 w-4 shrink-0 text-neutral-400 group-hover:translate-x-0.5 transition" />
                          </div>
                          {sheet.description && (
                            <p className="mt-1 text-xs text-neutral-500 line-clamp-2">
                              {sheet.description}
                            </p>
                          )}
                        </div>
                        <div className="mt-4 flex items-center justify-between border-t border-neutral-50 pt-2.5 text-[11px] text-neutral-400">
                          <span className="font-medium text-neutral-500">
                            By {sheet.ownerName}
                          </span>
                          <span>
                            {sheet.createdAt?.seconds 
                              ? new Date(sheet.createdAt.seconds * 1000).toLocaleDateString() 
                              : "Recently"}
                          </span>
                        </div>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Archived Sheets Segment */}
            {((user && archivedSheets.length > 0) || (!user && guestArchived.length > 0)) && (
              <div className="border-t border-neutral-200 pt-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Archive className="h-4 w-4 text-neutral-400" />
                    <span className="text-xs font-semibold text-neutral-600 uppercase tracking-wider">
                      Archived Vault
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowArchived(!showArchived)}
                    className="text-xs font-medium text-neutral-500 hover:text-neutral-800 underline transition-all focus:outline-hidden"
                  >
                    {showArchived ? "Hide archived sheets" : "Show archived sheets"}
                  </button>
                </div>

                {showArchived && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 mt-4 transition-all">
                    {/* User Owned Archived Sheets */}
                    {user && archivedSheets.map((sheet) => (
                      <a
                        key={sheet.id}
                        href={`#/sheet/${sheet.id}`}
                        className="flex flex-col justify-between rounded-lg border border-dashed border-neutral-200 bg-neutral-50 p-4 opacity-75 hover:opacity-100 hover:border-neutral-400 transition"
                      >
                        <div>
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-neutral-800 line-clamp-1 text-sm">
                              {sheet.title} (Archived)
                            </span>
                            <span className="rounded bg-neutral-200 px-1.5 py-0.5 text-[10px] font-semibold text-neutral-600 uppercase">
                              Legacy
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-neutral-400 line-clamp-1">
                            {sheet.description || "No description provided."}
                          </p>
                        </div>
                      </a>
                    ))}

                    {/* Guest Archived Cached Sheets */}
                    {!user && guestArchived.map((sheet) => (
                      <a
                        key={sheet.id}
                        href={`#/sheet/${sheet.id}`}
                        className="flex flex-col justify-between rounded-lg border border-dashed border-neutral-200 bg-neutral-50/70 p-4 opacity-75 hover:opacity-100 hover:border-neutral-400 transition"
                      >
                        <div>
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-neutral-800 line-clamp-1 text-sm">
                              {sheet.title} (Archived)
                            </span>
                            <span className="rounded bg-neutral-200 px-1.5 py-0.5 text-[10px] font-semibold text-neutral-600 uppercase">
                              Legacy
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-neutral-400 line-clamp-1">
                            Created by {sheet.ownerName}
                          </p>
                        </div>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}

          </div>

          {/* Right Column: Creation Tool */}
          <div className="space-y-6">
            
            {/* Action Card */}
            <div className="rounded-xl border border-neutral-200 bg-white p-5 shadow-xs">
              <h3 className="font-display font-bold text-neutral-950 text-base flex items-center gap-2">
                <ListPlus className="h-5 w-5 text-neutral-500" />
                Sheet Composer
              </h3>
              <p className="text-xs text-neutral-500 mt-1 leading-normal">
                Assemble high-integrity sign up systems for gatherings, coordinate shifts, or product distribution.
              </p>

              {user ? (
                <div className="mt-4">
                  {!showCreateForm ? (
                    <button
                      type="button"
                      onClick={() => setShowCreateForm(true)}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-neutral-900 py-2.5 text-xs font-semibold text-white hover:bg-neutral-800 shadow-xs transition active:scale-98 cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                      Compose Signup Sheet
                    </button>
                  ) : (
                    <form onSubmit={handleCreateSheet} className="space-y-4 mt-3 transition-all duration-300">
                      
                      {/* Title input */}
                      <div>
                        <label htmlFor="title" className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                          Sheet Title
                        </label>
                        <input
                          id="title"
                          type="text"
                          required
                          value={title}
                          onChange={(e) => setTitle(e.target.value.slice(0, 100))}
                          placeholder="e.g. Bake Sale Volunteering"
                          className="mt-1.5 w-full rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs focus:bg-white focus:border-neutral-900 focus:outline-hidden transition"
                        />
                      </div>

                      {/* Description Area */}
                      <div>
                        <label htmlFor="desc" className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                          Brief Description
                        </label>
                        <textarea
                          id="desc"
                          rows={3}
                          value={description}
                          onChange={(e) => setDescription(e.target.value.slice(0, 1000))}
                          placeholder="Provide details about location, dates, or contact person details."
                          className="mt-1.5 w-full rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs focus:bg-white focus:border-neutral-900 focus:outline-hidden transition"
                        />
                      </div>

                      {/* Action buttons */}
                      <div className="flex gap-2.5 pt-2 border-t border-neutral-100">
                        <button
                          type="button"
                          onClick={() => {
                            setShowCreateForm(false);
                            setTitle("");
                            setDescription("");
                          }}
                          className="flex-1 rounded-lg border border-neutral-200 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 hover:text-neutral-900 transition"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isSubmitting}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-neutral-950 py-2 text-xs font-semibold text-white hover:bg-neutral-800 transition disabled:opacity-50"
                        >
                          {isSubmitting ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              Composing...
                            </>
                          ) : (
                            "Publish"
                          )}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              ) : (
                <div className="mt-4 rounded-lg bg-neutral-50 p-4 text-center border border-neutral-100">
                  <p className="text-xs text-neutral-600 leading-normal">
                    Please register or authenticate in the top navigation bar to create and manage custom signup sheets.
                  </p>
                </div>
              )}
            </div>

          </div>
        </div>
      )}

    </div>
  );
};
