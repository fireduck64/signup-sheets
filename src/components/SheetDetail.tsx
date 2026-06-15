import React, { useState, useEffect } from "react";
import { User } from "firebase/auth";
import {
  doc,
  setDoc,
  deleteDoc,
  collection,
  onSnapshot,
  serverTimestamp,
  updateDoc,
  addDoc
} from "firebase/firestore";
import {
  ChevronLeft,
  Calendar,
  User as UserIcon,
  Archive,
  Unlock,
  Plus,
  Loader2,
  Trash2,
  PlusCircle,
  MinusCircle,
  PenLine,
  UserCheck,
  Check,
  X,
  Share2,
  ClipboardCheck,
  ClipboardCheck as CopyIcon
} from "lucide-react";
import { db, handleFirestoreError, OperationType, loginWithGoogle } from "../firebase";
import { Sheet, Activity, Signup } from "../types";

interface SheetDetailProps {
  sheetId: string;
  user: User | null;
}

export const SheetDetail: React.FC<SheetDetailProps> = ({ sheetId, user }) => {
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [signups, setSignups] = useState<Signup[]>([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  // Form states
  const [showAddActivity, setShowAddActivity] = useState(false);
  const [newActivityTitle, setNewActivityTitle] = useState("");
  const [newActivitySlots, setNewActivitySlots] = useState(3);
  const [actionLoading, setActionLoading] = useState(false);

  // Signup form active indexes: activityId_slotIndex mapped to editing state or true
  const [activeSignupForm, setActiveSignupForm] = useState<string | null>(null);
  const [signupNote, setSignupNote] = useState("");
  const [manualName, setManualName] = useState(""); // For owner manual bookings
  const [isManualBooking, setIsManualBooking] = useState(false);

  // Edit Note states
  const [activeEditForm, setActiveEditForm] = useState<string | null>(null);
  const [editNote, setEditNote] = useState("");
  const [editName, setEditName] = useState("");

  // Edit Sheet Title/Description states
  const [isEditingSheetMeta, setIsEditingSheetMeta] = useState(false);
  const [tempSheetTitle, setTempSheetTitle] = useState("");
  const [tempSheetDescription, setTempSheetDescription] = useState("");

  // Custom dialog modals state to replace native confirm/alerts (blocked in sandboxed iframes)
  const [confirmDeleteActivity, setConfirmDeleteActivity] = useState<Activity | null>(null);
  const [confirmReleaseSignup, setConfirmReleaseSignup] = useState<Signup | null>(null);
  const [signInPromptOpen, setSignInPromptOpen] = useState(false);
  const [customAlertMessage, setCustomAlertMessage] = useState<string | null>(null);

  const startEditingSheetMeta = () => {
    if (!sheet) return;
    setTempSheetTitle(sheet.title);
    setTempSheetDescription(sheet.description || "");
    setIsEditingSheetMeta(true);
  };

  const handleUpdateSheetMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sheet || !isOwner) return;
    if (!tempSheetTitle.trim()) return;

    setActionLoading(true);
    try {
      const sheetRef = doc(db, "sheets", sheetId);
      await updateDoc(sheetRef, {
        title: tempSheetTitle.trim(),
        description: tempSheetDescription.trim()
      });
      setIsEditingSheetMeta(false);
    } catch (err) {
      console.error("Failed to update sheet metadata: ", err);
      handleFirestoreError(err, OperationType.UPDATE, `sheets/${sheetId}`);
    } finally {
      setActionLoading(false);
    }
  };

  // Load Sheet detailed information dynamically via real-time onSnapshot listeners
  useEffect(() => {
    if (!sheetId) return;

    setLoading(true);

    // 1. Listen to Sheet Main Doc
    const unsubscribeSheet = onSnapshot(
      doc(db, "sheets", sheetId),
      (snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.data() as Omit<Sheet, "id">;
          setSheet({ id: snapshot.id, ...data });
        } else {
          setSheet(null);
        }
        setLoading(false);
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `sheets/${sheetId}`);
      }
    );

    // 2. Listen to Activities Subcollection
    const unsubscribeActivities = onSnapshot(
      collection(db, "sheets", sheetId, "activities"),
      (snapshot) => {
        const acts: Activity[] = [];
        snapshot.forEach((doc) => {
          acts.push(doc.data() as Activity);
        });
        
        // Sort by creation order
        acts.sort((a, b) => {
          const timeA = a.createdAt?.seconds || 0;
          const timeB = b.createdAt?.seconds || 0;
          return timeA - timeB;
        });

        setActivities(acts);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, `sheets/${sheetId}/activities`);
      }
    );

    // 3. Listen to Signups Subcollection
    const unsubscribeSignups = onSnapshot(
      collection(db, "sheets", sheetId, "signups"),
      (snapshot) => {
        const sups: Signup[] = [];
        snapshot.forEach((doc) => {
          sups.push(doc.data() as Signup);
        });
        setSignups(sups);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, `sheets/${sheetId}/signups`);
      }
    );

    return () => {
      unsubscribeSheet();
      unsubscribeActivities();
      unsubscribeSignups();
    };
  }, [sheetId]);

  // Record visited sheet in Local Storage and Firestore index
  useEffect(() => {
    if (!sheetId) return;

    // Local path registration
    try {
      const current = localStorage.getItem("signup_visited_sheets");
      const list = current ? JSON.parse(current) : [];
      if (!list.includes(sheetId)) {
        localStorage.setItem("signup_visited_sheets", JSON.stringify([...list, sheetId]));
      }
    } catch (e) {
      console.warn("Local storage registration failed", e);
    }

    // Firestore registration for registered users
    if (user && sheet) {
      const visitedRef = doc(db, "users", user.uid, "visitedSheets", sheetId);
      setDoc(visitedRef, {
        sheetId: sheetId,
        visitedAt: serverTimestamp(),
        title: sheet.title,
        ownerName: sheet.ownerName
      }, { merge: true }).catch((err) => {
        console.warn("Firestore visited tracking registration skipped: ", err);
      });
    }
  }, [user, sheet, sheetId]);

  // Copy shareable link to clipboard helper
  const handleCopyLink = () => {
    const shareableUrl = `${window.location.origin}${window.location.pathname}#/sheet/${sheetId}`;
    navigator.clipboard.writeText(shareableUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  // Determine owner privileges
  const isOwner = user && sheet && sheet.ownerId === user.uid;

  // Check 1-year archive boundary dynamically
  const isExpired = (): boolean => {
    if (!sheet || !sheet.createdAt) return false;
    const createdMs = sheet.createdAt.seconds 
      ? sheet.createdAt.seconds * 1000 
      : new Date(sheet.createdAt).getTime();
    const oneYearMs = 365 * 24 * 60 * 60 * 1000;
    return Date.now() - createdMs > oneYearMs;
  };

  const isArchived = sheet ? (sheet.archived || isExpired()) : false;

  // Archive and unarchive sheet toggles
  const handleToggleArchive = async () => {
    if (!sheet || !isOwner) return;
    setActionLoading(true);
    try {
      const sheetRef = doc(db, "sheets", sheetId);
      await updateDoc(sheetRef, {
        archived: !sheet.archived,
        archivedAt: !sheet.archived ? serverTimestamp() : null
      });
    } catch (err) {
      console.error("Failed to alter archive level status: ", err);
      handleFirestoreError(err, OperationType.UPDATE, `sheets/${sheetId}`);
    } finally {
      setActionLoading(false);
    }
  };

  // Create customized inline Activity
  const handleAddActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sheet || !isOwner || !newActivityTitle.trim()) return;

    setActionLoading(true);
    try {
      const activityCollection = collection(db, "sheets", sheetId, "activities");
      const activityDocRef = doc(activityCollection);
      
      await setDoc(activityDocRef, {
        id: activityDocRef.id,
        sheetId: sheetId,
        title: newActivityTitle.trim(),
        slotsCount: Math.max(1, Math.min(100, newActivitySlots)),
        createdAt: serverTimestamp()
      });

      setNewActivityTitle("");
      setNewActivitySlots(3);
      setShowAddActivity(false);
    } catch (err) {
      console.error("Failed to add activity: ", err);
      handleFirestoreError(err, OperationType.CREATE, `sheets/${sheetId}/activities`);
    } finally {
      setActionLoading(false);
    }
  };

  // Perform actual Delete Activity
  const performDeleteActivity = async () => {
    if (!sheet || !isOwner || !confirmDeleteActivity) return;
    const targetActivityId = confirmDeleteActivity.id;
    setConfirmDeleteActivity(null); // Close modal
    setActionLoading(true);
    try {
      // 1. Delete all associated slot fillings first for cleanup
      const activitySignups = signups.filter(s => s.activityId === targetActivityId);
      for (const signup of activitySignups) {
        await deleteDoc(doc(db, "sheets", sheetId, "signups", signup.id));
      }

      // 2. Delete activity document
      await deleteDoc(doc(db, "sheets", sheetId, "activities", targetActivityId));
    } catch (err) {
      console.error("Failed to delete activity: ", err);
      handleFirestoreError(err, OperationType.DELETE, `sheets/${sheetId}/activities/${targetActivityId}`);
    } finally {
      setActionLoading(false);
    }
  };

  // Adjust activity slots Count (up or down)
  const handleAdjustSlots = async (activity: Activity, direction: "up" | "down") => {
    if (!sheet || !isOwner) return;

    const currentSignups = signups.filter(s => s.activityId === activity.id);
    const maxSignedIndex = currentSignups.reduce((max, s) => Math.max(max, s.slotIndex), -1);

    let newSlots = activity.slotsCount;
    if (direction === "up") {
      newSlots = Math.min(100, activity.slotsCount + 1);
    } else if (direction === "down") {
      newSlots = Math.max(1, activity.slotsCount - 1);
      
      // Safety warning to prevent breaking active signups
      if (newSlots <= maxSignedIndex) {
        setCustomAlertMessage(`Cannot reduce slots representation below ${maxSignedIndex + 1} because slot ${maxSignedIndex + 1} is currently claimed by a volunteer. Clear that slot first.`);
        return;
      }
    }

    try {
      const activityRef = doc(db, "sheets", sheetId, "activities", activity.id);
      await updateDoc(activityRef, { slotsCount: newSlots });
    } catch (err) {
      console.error("Failed to adjust slot bounds: ", err);
      handleFirestoreError(err, OperationType.UPDATE, `sheets/${sheetId}/activities/${activity.id}`);
    }
  };

  // Trigger Google Account Authentication dynamically if attempting signup while logged out
  const ensureAuthenticated = async (): Promise<User | null> => {
    if (user) return user;
    setSignInPromptOpen(true);
    return null;
  };

  // Fill Slot signup (Claim volunteer slot)
  const handleClaimSlot = async (activityId: string, slotIndex: number) => {
    let currentUser = user;
    if (!currentUser) {
      currentUser = await ensureAuthenticated();
      if (!currentUser) return; // User skipped auth
    }

    // Set up unique lookup ID: activityId_slotIndex
    const signupId = `${activityId}_${slotIndex}`;
    
    setActionLoading(true);
    try {
      const signupRef = doc(db, "sheets", sheetId, "signups", signupId);

      // Determine identity properties based on owner override
      const assignedUserId = isManualBooking ? "manual-booking" : currentUser.uid;
      const assignedUserName = isManualBooking 
        ? (manualName.trim() || "Offline Volunteer") 
        : (currentUser.displayName || "Google Volunteer");

      await setDoc(signupRef, {
        id: signupId,
        sheetId: sheetId,
        activityId: activityId,
        slotIndex: slotIndex,
        userId: assignedUserId,
        userName: assignedUserName,
        note: signupNote.trim().slice(0, 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      // Clear input fields
      setSignupNote("");
      setManualName("");
      setIsManualBooking(false);
      setActiveSignupForm(null);
    } catch (err) {
      console.error("Failed to claim slot: ", err);
      handleFirestoreError(err, OperationType.CREATE, `sheets/${sheetId}/signups/${signupId}`);
    } finally {
      setActionLoading(false);
    }
  };

  // Perform actual Release Slot
  const performReleaseSlot = async () => {
    if (!confirmReleaseSignup) return;
    const targetSignupId = confirmReleaseSignup.id;
    setConfirmReleaseSignup(null); // Close modal
    setActionLoading(true);
    try {
      await deleteDoc(doc(db, "sheets", sheetId, "signups", targetSignupId));
    } catch (err) {
      console.error("Failed to release signup: ", err);
      handleFirestoreError(err, OperationType.DELETE, `sheets/${sheetId}/signups/${targetSignupId}`);
    } finally {
      setActionLoading(false);
    }
  };

  // Save edits made to and update existing signup notes or volunteer name representation
  const handleSaveEdit = async (signupId: string) => {
    const signup = signups.find(s => s.id === signupId);
    if (!signup) return;

    setActionLoading(true);
    try {
      const signupRef = doc(db, "sheets", sheetId, "signups", signupId);
      
      const updates: any = {
        note: editNote.trim().slice(0, 500),
        updatedAt: serverTimestamp()
      };

      // Owners are allowed to override volunteer visible display names too
      if (isOwner) {
        updates.userName = editName.trim() || signup.userName;
      }

      await updateDoc(signupRef, updates);

      setActiveEditForm(null);
      setEditNote("");
      setEditName("");
    } catch (err) {
      console.error("Failed to save note edit: ", err);
      handleFirestoreError(err, OperationType.UPDATE, `sheets/${sheetId}/signups/${signupId}`);
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-neutral-400" />
      </div>
    );
  }

  if (!sheet) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h2 className="font-display font-bold text-2xl text-neutral-900">Sheet Not Found</h2>
        <p className="text-neutral-500 mt-2 text-sm leading-relaxed">
          The requested signup sheet may have been deleted, or the unique identifier is incorrect. 
          Please verify the URL or return to your dashboard.
        </p>
        <a
          href="#/"
          className="mt-6 inline-flex items-center gap-2 rounded-lg bg-neutral-900 px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-800 transition"
        >
          <ChevronLeft className="h-4 w-4" /> Go to Dashboard
        </a>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      
      {/* Navigation and Top Controls */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-6">
        <a
          href="#/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-600 hover:text-neutral-950 transition"
          id="btn-back"
        >
          <ChevronLeft className="h-4 w-4" /> Back to Dashboard
        </a>

        {/* Share & Copy button */}
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex w-full sm:w-auto items-center justify-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 shadow-2xs hover:bg-neutral-50 hover:text-neutral-950 transition cursor-pointer"
            id="btn-copy-link"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-green-600 animate-pulse" />
                <span className="text-green-700 font-bold">Link Copied!</span>
              </>
            ) : (
              <>
                <Share2 className="h-3.5 w-3.5 text-neutral-500" />
                <span>Share Invitation Link</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Sheet Information Card */}
      <div className="rounded-xl border border-neutral-200 bg-white p-6 shadow-2xs mb-8" id="sheet-header">
        {isEditingSheetMeta ? (
          <form onSubmit={handleUpdateSheetMeta} className="space-y-4">
            <div className="border-b border-neutral-100 pb-2">
              <h2 className="text-xs font-bold text-neutral-900 uppercase tracking-wider">
                Edit Sheet Info
              </h2>
            </div>
            <div>
              <label htmlFor="edit-sheet-title" className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                Sheet Title
              </label>
              <input
                id="edit-sheet-title"
                type="text"
                required
                value={tempSheetTitle}
                onChange={(e) => setTempSheetTitle(e.target.value.slice(0, 100))}
                className="mt-1.5 w-full rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs focus:bg-white focus:border-neutral-900 focus:outline-hidden transition"
              />
            </div>

            <div>
              <label htmlFor="edit-sheet-desc" className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                Description
              </label>
              <textarea
                id="edit-sheet-desc"
                rows={4}
                value={tempSheetDescription}
                onChange={(e) => setTempSheetDescription(e.target.value.slice(0, 2000))}
                className="mt-1.5 w-full rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs focus:bg-white focus:border-neutral-900 focus:outline-hidden transition"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-neutral-100">
              <button
                type="button"
                onClick={() => setIsEditingSheetMeta(false)}
                className="rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionLoading}
                className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-950 px-3 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800 transition disabled:opacity-50 cursor-pointer"
              >
                {actionLoading && <Loader2 className="h-3 w-3 animate-spin" />}
                Save Changes
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row justify-between items-start gap-4">
              <div className="space-y-1">
                <h1 className="font-display text-2xl font-bold tracking-tight text-neutral-900 sm:text-3xl">
                  {sheet.title}
                </h1>
                <p className="text-xs text-neutral-500 flex flex-wrap items-center gap-3">
                  <span className="flex items-center gap-1">
                    <UserIcon className="h-3 w-3" /> By {sheet.ownerName} {isOwner && "(You)"}
                  </span>
                  <span className="flex items-center gap-1">
                    <Calendar className="h-3 w-3" /> 
                    Created {sheet.createdAt?.seconds 
                      ? new Date(sheet.createdAt.seconds * 1000).toLocaleDateString()
                      : "Recently"}
                  </span>
                </p>
              </div>

              {/* Archived Indicators */}
              {isArchived && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800 border border-amber-200">
                  <Archive className="h-3.5 w-3.5" />
                  Archived
                </span>
              )}
            </div>

            {sheet.description && (
              <div className="mt-4 border-t border-neutral-100 pt-3 text-sm text-neutral-600 leading-relaxed whitespace-pre-line">
                {sheet.description}
              </div>
            )}

            {/* Warning lock feedback banner when archived */}
            {isArchived && (
              <div className="mt-4 rounded-lg bg-amber-50/50 p-3 border border-amber-100 flex items-start gap-2.5 text-xs text-amber-800 leading-normal">
                <Archive className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">This sheet is Archived {isExpired() && "(Passed 1 Year Lifespan limit)"}.</p>
                  <p className="mt-0.5">All activities and sign-up slot additions/removals are strictly locked. No active adjustments may be performed.</p>
                </div>
              </div>
            )}

            {/* Owner Settings and Controls */}
            {isOwner && (
              <div className="mt-5 border-t border-neutral-100 pt-4 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={handleToggleArchive}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 hover:text-neutral-950 transition disabled:opacity-50 cursor-pointer"
                >
                  {sheet.archived ? (
                    <>
                      <Unlock className="h-3.5 w-3.5" /> Revive (Unarchive) Sheet
                    </>
                  ) : (
                    <>
                      <Archive className="h-3.5 w-3.5" /> File away (Archive) Sheet
                    </>
                  )}
                </button>

                {!isArchived && (
                  <>
                    <button
                      type="button"
                      onClick={startEditingSheetMeta}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 hover:text-neutral-950 transition cursor-pointer"
                    >
                      <PenLine className="h-3.5 w-3.5 text-neutral-500" />
                      Edit Title & Description
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowAddActivity(!showAddActivity)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-950 px-3 py-2 text-xs font-semibold text-white hover:bg-neutral-800 transition shadow-xs cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Volunteer Activity
                    </button>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Owner Adding Activity Inline Widget */}
      {showAddActivity && isOwner && !isArchived && (
        <form
          onSubmit={handleAddActivity}
          className="rounded-xl border border-neutral-200 bg-neutral-50 p-5 mb-8 space-y-4 shadow-sm"
        >
          <div className="flex items-center justify-between border-b border-neutral-200 pb-1.5">
            <h3 className="text-xs font-bold text-neutral-900 uppercase tracking-wider">
              Create New Activity Section
            </h3>
            <button
              type="button"
              onClick={() => setShowAddActivity(false)}
              className="text-neutral-400 hover:text-neutral-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="act-title" className="block text-[10px] font-bold uppercase text-neutral-500">
                Activity / Shift Title
              </label>
              <input
                id="act-title"
                type="text"
                required
                value={newActivityTitle}
                onChange={(e) => setNewActivityTitle(e.target.value.slice(0, 100))}
                placeholder="e.g. Welcome Desk (10am to Noon)"
                className="mt-1.5 w-full rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-xs focus:border-neutral-900 focus:outline-hidden transition"
              />
            </div>

            <div>
              <label htmlFor="act-slots" className="block text-[10px] font-bold uppercase text-neutral-500">
                Number of Slots
              </label>
              <input
                id="act-slots"
                type="number"
                min={1}
                max={100}
                required
                value={newActivitySlots}
                onChange={(e) => setNewActivitySlots(Math.max(1, parseInt(e.target.value, 10) || 1))}
                className="mt-1.5 w-full rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-xs text-center focus:border-neutral-900 focus:outline-hidden"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-neutral-100 pt-3">
            <button
              type="button"
              onClick={() => setShowAddActivity(false)}
              className="rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={actionLoading}
              className="rounded-md bg-neutral-950 px-3 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800 transition inline-flex items-center gap-1"
            >
              {actionLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Publish Section
            </button>
          </div>
        </form>
      )}

      {/* Main Core: Render Activities and Slots Grid */}
      <div className="space-y-6">
        <h2 className="font-display font-bold text-neutral-950 text-base border-b border-neutral-200 pb-2">
          Volunteer Schedule & Slots
        </h2>

        {activities.length === 0 ? (
          <div className="rounded-xl border border-dashed border-neutral-200 bg-white p-8 text-center">
            <p className="text-sm text-neutral-500">
              There are currently no activities initialized for this sheet.
            </p>
            {isOwner && !isArchived && (
              <button
                type="button"
                onClick={() => setShowAddActivity(true)}
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-950 hover:underline"
              >
                Add initial schedule section &rarr;
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {activities.map((activity) => {
              // Extract signups currently allocated to this specific activityId
              const activitySignups = signups.filter((s) => s.activityId === activity.id);
              const filledCount = activitySignups.length;
              const slotsCount = activity.slotsCount;
              const openSlotsCount = Math.max(0, slotsCount - filledCount);

              return (
                <div
                  key={activity.id}
                  className="rounded-xl border border-neutral-200 bg-white overflow-hidden shadow-2xs"
                >
                  
                  {/* Activity Bar Header */}
                  <div className="flex flex-col sm:flex-row justify-between sm:items-center bg-neutral-50 px-5 py-3.5 border-b border-neutral-200 gap-3">
                    <div className="space-y-1">
                      <h3 className="font-semibold text-neutral-900 text-sm leading-tight">
                        {activity.title}
                      </h3>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-semibold text-neutral-500 bg-neutral-200/60 rounded px-1.5 py-0.5">
                          {filledCount} of {slotsCount} slots filled
                        </span>
                        {openSlotsCount > 0 && !isArchived && (
                          <span className="text-[10px] text-green-600 bg-green-50 rounded border border-green-100 px-1.5 py-0.5 font-medium animate-pulse">
                            {openSlotsCount} open
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Owner specific row modification gates */}
                    {isOwner && !isArchived && (
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-neutral-400 font-medium text-[10px]">Slots:</span>
                        
                        <button
                          type="button"
                          onClick={() => handleAdjustSlots(activity, "down")}
                          title="Decrease slots count"
                          className="text-neutral-500 hover:text-neutral-900 p-0.5"
                        >
                          <MinusCircle className="h-4.5 w-4.5" />
                        </button>
                        
                        <span className="font-mono text-xs font-semibold text-neutral-800 bg-white border border-neutral-200 px-2 rounded">
                          {slotsCount}
                        </span>

                        <button
                          type="button"
                          onClick={() => handleAdjustSlots(activity, "up")}
                          title="Increase slots count"
                          className="text-neutral-500 hover:text-neutral-900 p-0.5"
                        >
                          <PlusCircle className="h-4.5 w-4.5" />
                        </button>

                        <div className="h-4 w-px bg-neutral-200 mx-1" />

                        <button
                          type="button"
                          onClick={() => setConfirmDeleteActivity(activity)}
                          title="Delete activity"
                          className="text-neutral-400 hover:text-red-500 p-1 font-semibold cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Slots Mapping from index 0 up to slotsCount - 1 */}
                  <div className="divide-y divide-neutral-100">
                    {Array.from({ length: slotsCount }).map((_, index) => {
                      // Check if a volunteer is already signed up for this slot index
                      const signup = activitySignups.find((s) => s.slotIndex === index);
                      const keyRef = `${activity.id}_${index}`;
                      const isEditing = activeEditForm === keyRef;
                      const isSigningUp = activeSignupForm === keyRef;

                      return (
                        <div key={index} className="p-4 sm:px-5 flex flex-col gap-3 transition">
                          
                          {/* Inner Row display */}
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                            <div className="flex items-start gap-3">
                              <span className="font-mono text-[10px] font-semibold text-neutral-400 bg-neutral-100 rounded px-1.5 py-0.5 shrink-0 mt-0.5">
                                Slot {index + 1}
                              </span>

                              {signup ? (
                                <div className="space-y-0.5">
                                  <p className="font-semibold text-neutral-900 flex items-center gap-1.5">
                                    <span className="text-neutral-950 inline-flex items-center gap-1">
                                      <UserCheck className="h-3.5 w-3.5 text-neutral-400 shrink-0" />
                                      {signup.userName}
                                    </span>
                                    {user && signup.userId === user.uid && (
                                      <span className="rounded-sm bg-neutral-100 px-1 py-0.5 text-[9px] font-bold text-neutral-500 font-sans uppercase">
                                        You
                                      </span>
                                    )}
                                  </p>
                                  {signup.note && (
                                    <p className="text-neutral-600 italic bg-neutral-50 border border-neutral-100 rounded px-2.5 py-1 mt-1 font-sans text-[11px] leading-relaxed break-all">
                                      &ldquo;{signup.note}&rdquo;
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <span className="text-neutral-400 italic">
                                  Available Slot
                                </span>
                              )}
                            </div>

                            {/* Utility Buttons: Signup / Release / Edit */}
                            {!isArchived && (
                              <div className="flex items-center gap-1.5 sm:self-center shrink-0">
                                
                                {/* Slot is Claimed */}
                                {signup ? (
                                  <>
                                    {/* Edit triggers */}
                                    {((user && signup.userId === user.uid) || isOwner) && !isEditing && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setActiveEditForm(keyRef);
                                          setEditNote(signup.note);
                                          setEditName(signup.userName);
                                        }}
                                        className="inline-flex h-7 items-center gap-1 rounded bg-neutral-50 border border-neutral-200 px-2.5 text-[10px] font-semibold text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950 transition cursor-pointer"
                                      >
                                        <PenLine className="h-3 w-3" /> Edit Note
                                      </button>
                                    )}

                                    {/* Release triggers */}
                                    {((user && signup.userId === user.uid) || isOwner) && (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmReleaseSignup(signup)}
                                        className="inline-flex h-7 items-center gap-1 rounded border border-transparent bg-red-50 text-red-600 px-2.5 text-[10px] font-semibold hover:bg-red-100 hover:text-red-700 transition cursor-pointer"
                                      >
                                        <X className="h-3 w-3" /> 
                                        {isOwner ? "Remove" : "Release"}
                                      </button>
                                    )}
                                  </>
                                ) : (
                                  /* Slot is Empty -> Display "+ Sign Up" if form is closed */
                                  !isSigningUp && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActiveSignupForm(keyRef);
                                        setSignupNote("");
                                        setManualName("");
                                        setIsManualBooking(false);
                                      }}
                                      className="inline-flex h-7 items-center gap-1 rounded bg-neutral-900 text-white px-3 text-[10px] font-bold hover:bg-neutral-800 transition cursor-pointer"
                                    >
                                      <Plus className="h-3.5 w-3.5" /> Sign Up
                                    </button>
                                  )
                                )}
                              </div>
                            )}
                          </div>

                          {/* INLINE EXPANSION: Creating Signup Form */}
                          {isSigningUp && !isArchived && (
                            <div className="mt-2 border-t border-neutral-100 pt-3 bg-neutral-50/50 p-3 rounded-lg border border-neutral-200 space-y-3.5 transition-all">
                              
                              <div className="flex items-center justify-between">
                                <span className="text-[10px] font-bold text-neutral-800 uppercase tracking-wider">
                                  Claim Slot {index + 1}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setActiveSignupForm(null)}
                                  className="text-neutral-400 hover:text-neutral-600"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>

                              {/* Owner Manual Assignment Mode Toggle */}
                              {isOwner && (
                                <div className="flex items-center gap-2 bg-white px-2.5 py-1.5 rounded border border-neutral-200">
                                  <input
                                    id={`manual-chk-${keyRef}`}
                                    type="checkbox"
                                    checked={isManualBooking}
                                    onChange={(e) => setIsManualBooking(e.target.checked)}
                                    className="rounded text-neutral-900 focus:ring-neutral-900 h-3.5 w-3.5 cursor-pointer"
                                  />
                                  <label
                                    htmlFor={`manual-chk-${keyRef}`}
                                    className="text-[10px] font-semibold text-neutral-700 select-none cursor-pointer"
                                  >
                                    Fill manually for someone else (offline RSVP / texting)
                                  </label>
                                </div>
                              )}

                              <div className="space-y-2">
                                {isManualBooking && isOwner && (
                                  <div>
                                    <label htmlFor={`manual-name-${keyRef}`} className="block text-[9px] font-bold text-neutral-500 uppercase">
                                      Volunteer Full Name
                                    </label>
                                    <input
                                      id={`manual-name-${keyRef}`}
                                      type="text"
                                      required
                                      value={manualName}
                                      onChange={(e) => setManualName(e.target.value.slice(0, 100))}
                                      placeholder="e.g. Grandma Smith"
                                      className="mt-1 w-full rounded border border-neutral-200 bg-white px-2.5 py-1.5 text-xs focus:border-neutral-900 focus:outline-hidden"
                                    />
                                  </div>
                                )}

                                <div>
                                  <label htmlFor={`note-input-${keyRef}`} className="block text-[9px] font-bold text-neutral-500 uppercase">
                                    Add Note (expected single line, e.g. "I'll bring chocolate chip")
                                  </label>
                                  <input
                                    id={`note-input-${keyRef}`}
                                    type="text"
                                    value={signupNote}
                                    onChange={(e) => setSignupNote(e.target.value.slice(0, 150))}
                                    placeholder="e.g. Bringing gluten-free options"
                                    className="mt-1 w-full rounded border border-neutral-200 bg-white px-2.5 py-1.5 text-xs focus:border-neutral-900 focus:outline-hidden"
                                  />
                                </div>
                              </div>

                              <div className="flex justify-end gap-2 text-xs">
                                <button
                                  type="button"
                                  onClick={() => setActiveSignupForm(null)}
                                  className="rounded border border-neutral-200 bg-white px-3 py-1 font-semibold text-neutral-700 hover:bg-neutral-50 transition"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={actionLoading}
                                  onClick={() => handleClaimSlot(activity.id, index)}
                                  className="rounded bg-neutral-900 px-3 py-1 font-bold text-white hover:bg-neutral-800 transition inline-flex items-center gap-1"
                                >
                                  {actionLoading ? "Processing..." : "Claim Slot"}
                                </button>
                              </div>
                            </div>
                          )}

                          {/* INLINE EXPANSION: Note Editing Form */}
                          {isEditing && signup && !isArchived && (
                            <div className="mt-2 border-t border-neutral-100 pt-3 bg-neutral-50/50 p-3 rounded-lg border border-neutral-200 space-y-3 transition-all">
                              <span className="text-[10px] font-bold text-neutral-800 uppercase tracking-wider">
                                Edit Note/Details
                              </span>

                              <div className="space-y-2">
                                {isOwner && (
                                  <div>
                                    <label htmlFor={`edit-name-${keyRef}`} className="block text-[9px] font-bold text-neutral-500 uppercase">
                                      Volunteer Name
                                    </label>
                                    <input
                                      id={`edit-name-${keyRef}`}
                                      type="text"
                                      value={editName}
                                      onChange={(e) => setEditName(e.target.value.slice(0, 100))}
                                      placeholder="Name"
                                      className="mt-1 w-full rounded border border-neutral-200 bg-white px-2.5 py-1.5 text-xs focus:border-neutral-900 focus:outline-hidden"
                                    />
                                  </div>
                                )}

                                <div>
                                  <label htmlFor={`edit-note-${keyRef}`} className="block text-[9px] font-bold text-neutral-500 uppercase">
                                    Volunteer Note
                                  </label>
                                  <input
                                    id={`edit-note-${keyRef}`}
                                    type="text"
                                    value={editNote}
                                    onChange={(e) => setEditNote(e.target.value.slice(0, 150))}
                                    placeholder="e.g. Bringing alternate chocolate chip"
                                    className="mt-1 w-full rounded border border-neutral-200 bg-white px-2.5 py-1.5 text-xs focus:border-neutral-900 focus:outline-hidden"
                                  />
                                </div>
                              </div>

                              <div className="flex justify-end gap-2 text-xs">
                                <button
                                  type="button"
                                  onClick={() => setActiveEditForm(null)}
                                  className="rounded border border-neutral-200 bg-white px-3 py-1 font-semibold text-neutral-700 hover:bg-neutral-50 transition"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={actionLoading}
                                  onClick={() => handleSaveEdit(signup.id)}
                                  className="rounded bg-neutral-900 px-3 py-1 font-bold text-white hover:bg-neutral-800 transition inline-flex items-center gap-1"
                                >
                                  Save Updates
                                </button>
                              </div>
                            </div>
                          )}

                        </div>
                      );
                    })}
                  </div>

                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 5. Custom Dialog overlays to prevent iframe confirm/alert restrictions */}

      {/* Delete Activity Modal */}
      {confirmDeleteActivity && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs transition-opacity duration-200">
          <div className="w-full max-w-sm rounded-xl border border-neutral-200 bg-white p-5 shadow-lg space-y-4">
            <div className="flex items-start gap-3">
              <div className="rounded-full bg-red-50 p-2 text-red-600 shrink-0">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display font-semibold text-neutral-900 text-sm">
                  Delete Volunteer Activity?
                </h3>
                <p className="text-xs text-neutral-500 leading-relaxed">
                  Are you sure you want to delete <span className="font-semibold text-neutral-800">&ldquo;{confirmDeleteActivity.title}&rdquo;</span>? All associated volunteer signups will also be permanently removed.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2.5 pt-2 border-t border-neutral-100">
              <button
                type="button"
                onClick={() => setConfirmDeleteActivity(null)}
                className="rounded-lg border border-neutral-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={performDeleteActivity}
                className="rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-500 transition cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Release/Remove Signup Modal */}
      {confirmReleaseSignup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs transition-opacity duration-200">
          <div className="w-full max-w-sm rounded-xl border border-neutral-200 bg-white p-5 shadow-lg space-y-4">
            <div className="flex items-start gap-3">
              <div className="rounded-full bg-red-50 p-2 text-red-600 shrink-0">
                <X className="h-5 w-5" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display font-semibold text-neutral-900 text-sm">
                  {isOwner ? "Remove Volunteer?" : "Release Slot?"}
                </h3>
                <p className="text-xs text-neutral-500 leading-relaxed">
                  {isOwner 
                    ? `As the creator, do you want to remove ${confirmReleaseSignup.userName} from this slot?`
                    : "Are you sure you want to release yourself from this volunteer slot?"
                  }
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2.5 pt-2 border-t border-neutral-100">
              <button
                type="button"
                onClick={() => setConfirmReleaseSignup(null)}
                className="rounded-lg border border-neutral-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={performReleaseSlot}
                className="rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-500 transition cursor-pointer"
              >
                {isOwner ? "Remove Participant" : "Release Slot"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Google Sign In Prompt Modal */}
      {signInPromptOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs transition-opacity duration-200">
          <div className="w-full max-w-sm rounded-xl border border-neutral-200 bg-white p-5 shadow-lg space-y-4 text-center">
            <div className="mx-auto rounded-full bg-neutral-100 p-3 text-neutral-800 w-12 h-12 flex items-center justify-center">
              <UserIcon className="h-6 w-6" />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-display font-bold text-neutral-900 text-sm">
                Sign in with Google Required
              </h3>
              <p className="text-xs text-neutral-500 leading-relaxed px-2">
                You must be signed in with Google to claim a volunteer slot so organizers can contact you.
              </p>
            </div>
            <div className="flex flex-col gap-2 pt-2 border-t border-neutral-100">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await loginWithGoogle();
                    setSignInPromptOpen(false);
                  } catch (e) {
                    setCustomAlertMessage("Google Authentication cancelled or failed. Please try again.");
                  }
                }}
                className="w-full rounded-lg bg-neutral-950 px-3.5 py-2 text-xs font-bold text-white hover:bg-neutral-800 transition cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                Sign in with Google
              </button>
              <button
                type="button"
                onClick={() => setSignInPromptOpen(false)}
                className="w-full rounded-lg border border-neutral-200 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition cursor-pointer"
              >
                Not Now
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Generic Custom Alert/Error Modal */}
      {customAlertMessage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs transition-opacity duration-200">
          <div className="w-full max-w-sm rounded-xl border border-neutral-200 bg-white p-5 shadow-lg space-y-4">
            <div className="flex items-start gap-3">
              <div className="rounded-full bg-amber-50 p-2 text-amber-600 shrink-0">
                <MinusCircle className="h-5 w-5" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display font-semibold text-neutral-900 text-sm">
                  Adjustment Restriction
                </h3>
                <p className="text-xs text-neutral-500 leading-relaxed">
                  {customAlertMessage}
                </p>
              </div>
            </div>
            <div className="flex justify-end pt-2 border-t border-neutral-100">
              <button
                type="button"
                onClick={() => setCustomAlertMessage(null)}
                className="rounded-lg bg-neutral-950 px-4 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800 transition cursor-pointer"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
