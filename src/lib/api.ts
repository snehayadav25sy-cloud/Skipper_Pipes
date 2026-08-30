/** Skipper Pipes API client. */

const API_BASE = import.meta.env.VITE_API_URL || "https://apiskipperpipes.sarva.cloud";

export function getToken(): string | null { return localStorage.getItem("skipperpipes_token"); }
export function setToken(token: string) { localStorage.setItem("skipperpipes_token", token); }
export function clearToken() { localStorage.removeItem("skipperpipes_token"); localStorage.removeItem("skipperpipes_user"); }
export function getStoredUser(): { id: string; email: string; name: string } | null {
  const value = localStorage.getItem("skipperpipes_user");
  return value ? JSON.parse(value) as { id: string; email: string; name: string } : null;
}
export function setStoredUser(user: { id: string; email: string; name: string }) { localStorage.setItem("skipperpipes_user", JSON.stringify(user)); }
export function isAuthenticated(): boolean { return Boolean(getToken()); }

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { ...(options.headers as Record<string, string> || {}) };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (!(options.body instanceof FormData)) headers["Content-Type"] = "application/json";
  const response = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await response.json() as { error?: string } & T;
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}

export async function signup(firstName: string, lastName: string, email: string, password: string) {
  const data = await apiFetch<{ token: string; user: { id: string; email: string; name: string } }>("/api/signup", { method: "POST", body: JSON.stringify({ firstName, lastName, email, password }) });
  setToken(data.token); setStoredUser(data.user); return data;
}
export async function login(email: string, password: string) {
  const data = await apiFetch<{ token: string; user: { id: string; email: string; name: string } }>("/api/login", { method: "POST", body: JSON.stringify({ email, password }) });
  setToken(data.token); setStoredUser(data.user); return data;
}
export function logout() { clearToken(); }

export interface Meeting {
  id: string; userId: string; title: string; host: string; duration: string; date: string; recordedAt: string; status: "processing" | "ready"; audioPath: string | null;
}
type StoredMeeting = { id: string; user_id: string; title: string; instructor: string; duration: string; date: string; uploaded_at: string; status: "processing" | "ready"; audio_path: string | null };
const toMeeting = (item: StoredMeeting): Meeting => ({ id: item.id, userId: item.user_id, title: item.title, host: item.instructor || "Meeting host", duration: item.duration, date: item.date, recordedAt: item.uploaded_at, status: item.status, audioPath: item.audio_path });

export async function getMeetings(): Promise<Meeting[]> { return (await apiFetch<StoredMeeting[]>("/api/lectures")).map(toMeeting); }
export async function createMeeting(title: string, host: string, audioFile?: File): Promise<Meeting> {
  const formData = new FormData(); formData.append("title", title); formData.append("instructor", host || "Meeting host"); if (audioFile) formData.append("audio", audioFile);
  return toMeeting(await apiFetch<StoredMeeting>("/api/lectures", { method: "POST", body: formData }));
}
export async function deleteMeeting(id: string) { return apiFetch(`/api/lectures/${id}`, { method: "DELETE" }); }

export async function triggerMeetingAnalysis(meetingId: string) { return apiFetch(`/api/lectures/${meetingId}/analyze`, { method: "POST" }); }
export async function getMeetingAnalysis(meetingId: string) { return apiFetch<{ lecture: StoredMeeting; analysis: unknown }>(`/api/lectures/${meetingId}/analysis`); }
export async function regenerateMeetingAnalysis(meetingId: string) { return apiFetch(`/api/lectures/${meetingId}/regenerate`, { method: "POST" }); }
export async function getMeetingStatus(meetingId: string): Promise<{ status: string }> { return apiFetch(`/api/lectures/${meetingId}/status`); }

export interface ChatMessage { role: "user" | "assistant"; content: string; timestamp?: string; }
export interface ChatSession { id: string; title: string; messages: ChatMessage[]; created_at: string; updated_at: string; }
export async function chatWithAssistant(meetingId: string, sessionId: string, message: string, context: string): Promise<{ reply: string; session_id: string }> {
  return apiFetch(`/api/lectures/${meetingId}/chat`, { method: "POST", body: JSON.stringify({ session_id: sessionId, message, context }) });
}
export async function getChatSessions(meetingId: string): Promise<ChatSession[]> { return apiFetch(`/api/lectures/${meetingId}/chat-sessions`); }
export async function createChatSession(meetingId: string, title: string): Promise<ChatSession> { return apiFetch(`/api/lectures/${meetingId}/chat-sessions`, { method: "POST", body: JSON.stringify({ title }) }); }
export async function deleteChatSession(meetingId: string, sessionId: string): Promise<void> { return apiFetch(`/api/lectures/${meetingId}/chat-sessions/${sessionId}`, { method: "DELETE" }); }

export async function submitContact(name: string, email: string, subject: string, message: string) { return apiFetch("/api/contact", { method: "POST", body: JSON.stringify({ name, email, subject, message }) }); }
export async function checkHealth() { return apiFetch("/api/health"); }

export interface Team { id: string; name: string; emails: string[]; created_at: string; }
export async function getTeams(): Promise<Team[]> { return apiFetch("/api/student-groups"); }
export async function createTeam(name: string, emails: string[]): Promise<Team> { return apiFetch("/api/student-groups", { method: "POST", body: JSON.stringify({ name, emails }) }); }
export async function updateTeam(id: string, name: string, emails: string[]): Promise<Team> { return apiFetch(`/api/student-groups/${id}`, { method: "PUT", body: JSON.stringify({ name, emails }) }); }
export async function deleteTeam(id: string) { return apiFetch(`/api/student-groups/${id}`, { method: "DELETE" }); }
export async function searchUsers(query: string): Promise<{ email: string; name: string }[]> { return apiFetch(`/api/users/search?q=${encodeURIComponent(query)}`); }

export interface SharedMeeting { id: string; meetingId: string; meetingTitle: string; shared_by: string; shared_by_name: string; shared_at: string; }
type StoredSharedMeeting = { id: string; lecture_id: string; lecture_title: string; shared_by: string; shared_by_name: string; shared_at: string };
const toSharedMeeting = (item: StoredSharedMeeting): SharedMeeting => ({ id: item.id, meetingId: item.lecture_id, meetingTitle: item.lecture_title, shared_by: item.shared_by, shared_by_name: item.shared_by_name, shared_at: item.shared_at });
export async function shareMeeting(meetingId: string, teamId: string) { return apiFetch(`/api/lectures/${meetingId}/share`, { method: "POST", body: JSON.stringify({ group_id: teamId }) }); }
export async function getSharedMeetings(): Promise<SharedMeeting[]> { return (await apiFetch<StoredSharedMeeting[]>("/api/shared-lectures")).map(toSharedMeeting); }
