export interface Sheet {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  description: string;
  createdAt: any; // Firestore Timestamp
  archived: boolean;
  archivedAt?: any; // Firestore Timestamp
}

export interface Activity {
  id: string;
  sheetId: string;
  title: string;
  slotsCount: number;
  createdAt: any;
}

export interface Signup {
  id: string;
  sheetId: string;
  activityId: string;
  slotIndex: number;
  userId: string;
  userName: string;
  note: string;
  createdAt: any;
  updatedAt: any;
}

export interface VisitedSheet {
  sheetId: string;
  visitedAt: any;
  title: string;
  ownerName: string;
}
