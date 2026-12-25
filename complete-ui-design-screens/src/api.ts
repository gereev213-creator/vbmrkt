import type { Comment, Project } from "./data";
import { getTelegramInitData } from "./telegram";

export type TelegramProfile = {
  id: number;
  username?: string;
  first_name: string;
  last_name?: string;
  photo_url?: string;
};

const apiUrl = import.meta.env.VITE_TELEGRAM_API_URL?.replace(/\/+$/, "");

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const initData = getTelegramInitData();
  if (!initData) throw new Error("Telegram не передал данные запуска. Откройте приложение кнопкой в чате бота.");
  if (!apiUrl) throw new Error("Сервер приложения не настроен");

  const headers = new Headers(options.headers);
  headers.set("content-type", "application/json");
  headers.set("x-telegram-init-data", initData);
  const response = await fetch(`${apiUrl}${path}`, {
    ...options,
    headers,
  });
  if (!response.ok) {
    const responseText = await response.text();
    let message = responseText;
    try {
      message = JSON.parse(responseText).error ?? responseText;
    } catch {
      // Worker errors may also be plain text.
    }
    throw new Error(message || "Не удалось выполнить запрос");
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export const loadMarketplace = () =>
  request<{ user: TelegramProfile; projects: Project[] }>("/api/bootstrap");

export const createProject = (project: Omit<Project, "id" | "author" | "authorId" | "likes" | "comments" | "boost" | "liked" | "saved">) =>
  request<Project>("/api/projects", { method: "POST", body: JSON.stringify(project) });

export const setProjectLike = (id: number, liked: boolean) =>
  request<{ liked: boolean; likes: number }>(`/api/projects/${id}/like`, { method: "POST", body: JSON.stringify({ active: liked }) });

export const setProjectFavorite = (id: number, saved: boolean) =>
  request<{ saved: boolean }>(`/api/projects/${id}/favorite`, { method: "POST", body: JSON.stringify({ active: saved }) });

export const loadComments = (id: number) =>
  request<Comment[]>(`/api/projects/${id}/comments`);

export const createComment = (id: number, text: string) =>
  request<Comment>(`/api/projects/${id}/comments`, { method: "POST", body: JSON.stringify({ text }) });

export const setCommentLike = (id: number, liked: boolean) =>
  request<{ liked: boolean; likes: number }>(`/api/comments/${id}/like`, { method: "POST", body: JSON.stringify({ active: liked }) });
