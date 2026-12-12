/* eslint-disable react-refresh/only-export-components -- context, hook and route policy form one small tenant-AI API */
import { createContext, useContext, type ReactNode } from "react";
export const TENANT_AI_SETTING_KEY = "ai.enabled";
const TenantAiContext = createContext(true);
export function TenantAiProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) { return <TenantAiContext.Provider value={enabled}>{children}</TenantAiContext.Provider>; }
export function useTenantAiEnabled(): boolean { return useContext(TenantAiContext); }
export function isTenantAiPath(path: string): boolean { return /\/(?:ai-insights|mito(?:-[a-z]+)?|chatbot|ai-workspace|doubts)(?:\/|$)/i.test(path); }
