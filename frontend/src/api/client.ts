import axios from "axios";
import type { LegalDocument, ListResponse, UploadResponse } from "../types";

const http = axios.create({
  baseURL: "http://localhost:8000",
  timeout: 60_000,
});

export const api = {
  health: () =>
    http.get<{ status: string; groq_model: string }>("/health").then(r => r.data),

  upload: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    form.append("auto_analyze", "true");
    return http.post<UploadResponse>("/documents/upload", form, {
      headers: { "Content-Type": "multipart/form-data" },
    }).then(r => r.data);
  },

  list: () =>
    http.get<ListResponse>("/documents").then(r => r.data),

  get: (docId: string) =>
    http.get<LegalDocument>(`/documents/${docId}`).then(r => r.data),

  analyze: (docId: string, force = false) =>
    http.post(`/documents/${docId}/analyze?force=${force}`).then(r => r.data),

  query: (docId: string, question: string) =>
    http.post<{ answer: string; question: string }>(
      `/documents/${docId}/query`,
      null,
      { params: { question } }
    ).then(r => r.data),

  delete: (docId: string) =>
    http.delete(`/documents/${docId}`).then(r => r.data),
};
