export type ProjectRole = 'leader' | 'member';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type AuthProvider = 'local' | 'google';

export interface User {
  id: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  roleTitle: string;
  authProvider?: AuthProvider;
  googleId?: string | null;
  createdAt: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  cover: string | null;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectSummary extends Project {
  role: ProjectRole;
  memberCount: number;
  taskCount: number;
  doneCount: number;
}

export interface Member {
  projectId: string;
  userId: string;
  role: ProjectRole;
  joinedAt: string;
  user: User;
}

export interface Column {
  id: string;
  projectId: string;
  title: string;
  position: number;
  isArchived?: boolean;
  wipLimit?: number | null;
  createdAt: string;
}

export interface Assignee {
  taskId: string;
  userId: string;
  assignedBy: string | null;
  assignedByName: string | null;
  assignedAt: string;
  user: User;
}

export interface ChecklistItem {
  id: string;
  taskId: string;
  content: string;
  isDone: boolean;
  position: number;
  createdAt: string;
}

export interface Comment {
  id: string;
  taskId: string;
  userId: string;
  content: string;
  createdAt: string;
  user: User;
}

export interface TaskAttachment {
  id: string;
  taskId: string;
  uploadedBy: string | null;
  uploadedByName?: string | null;
  fileName: string;
  mimeType: string;
  fileSize: number;
  dataUrl: string;
  createdAt: string;
}

export type Attachment = TaskAttachment;

export interface Task {
  id: string;
  projectId: string;
  columnId: string;
  title: string;
  description: string;
  priority: TaskPriority;
  labels: string[];
  cover: string | null;
  dueDate: string | null;
  position: number;
  isArchived?: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  assignees: Assignee[];
  checklists: ChecklistItem[];
  comments: Comment[];
  attachments?: TaskAttachment[];
}

export interface ActivityLog {
  id: string;
  projectId: string;
  actorId: string | null;
  action: string;
  metadata: Record<string, unknown>;
  createdAt: string;
  actor: User | null;
}

export interface NotificationItem {
  id: string;
  userId: string;
  projectId: string | null;
  projectName?: string | null;
  taskId: string | null;
  taskTitle?: string | null;
  actorId: string | null;
  actor: User | null;
  type: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface ProjectInvite {
  id: string;
  projectId: string;
  token: string;
  email: string | null;
  role: ProjectRole;
  invitedBy: string | null;
  inviterName?: string | null;
  expiresAt: string | null;
  acceptedAt: string | null;
  createdAt: string;
}

export interface InvitePreview {
  valid: boolean;
  projectId?: string;
  projectName: string;
  inviterName: string | null;
  role: ProjectRole;
  expired: boolean;
  alreadyAccepted: boolean;
  restrictedEmail: string | null;
}

export interface DashboardTaskSummary {
  id: string;
  projectId: string;
  projectName: string;
  columnId: string;
  columnTitle: string;
  isDone: boolean;
  title: string;
  priority: TaskPriority;
  labels: string[];
  cover: string | null;
  dueDate: string | null;
  updatedAt: string;
  assignees: Assignee[];
  checklistTotal: number;
  checklistDone: number;
  commentCount: number;
}

export interface DashboardKPIs {
  inProgress: number;
  dueSoonOrOverdue: number;
  completed: number;
  totalProjects: number;
}

export interface DashboardData {
  user: User;
  kpis: DashboardKPIs;
  projects: ProjectSummary[];
  assignedToMe: DashboardTaskSummary[];
  delegatedByMe: DashboardTaskSummary[];
}

export interface ProjectDetailData {
  project: Project;
  myRole: ProjectRole;
  members: Member[];
  columns: Column[];
  tasks: Task[];
  archivedTasks?: Task[];
  activities: ActivityLog[];
}
