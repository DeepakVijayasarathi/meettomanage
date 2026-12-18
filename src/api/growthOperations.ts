import { apiFetch } from "@/lib/api";

export interface ReferralProgram { id:string; name:string; currency:string; cashbackAmount:number; cashbackPercent:number|null; minimumQualifyingPayment:number; coolingOffDays:number; isActive:boolean }
export interface Referral { id:string; code:string; source:string|null; status:string; createdAtUtc:string; referralProgram:ReferralProgram }
export interface ReferralLedgerEntry { id:string; parentProfileId:string; type:string; amount:number; currency:string; description:string; occurredAtUtc:string }
export interface CompensationRule { id:string; formula:string; rate:number; currency:string; effectiveFrom:string; effectiveTo:string|null; countOnlyPresentStudents:boolean; course?:{name:string}|null }
export interface InstallmentSchedule { id:string; sequence:number; dueDate:string; amount:number; amountPaid:number; status:string }
export interface InstallmentPlan { id:string; status:string; notes:string|null; invoice:{invoiceNumber:string;currency:string}; schedules:InstallmentSchedule[] }
export interface CurrencySettlement { id:string; chargedCurrency:string; chargedAmount:number; settlementCurrency:string; settlementAmount:number; netSettlementAmount:number; exchangeRate:number; status:string; gatewaySettlementId:string|null }
export interface AdmissionCampaign { id:string; name:string; subject:string; status:string; daysBeforeCompletion:number; daysAfterCompletion:number; triggerCourse:{name:string}; nextCourse?:{name:string}|null; nextBatch?:{name:string}|null }

const root="/api/growth-operations";
export const listReferralPrograms=()=>apiFetch<ReferralProgram[]>(`${root}/referral-programs`);
export const listReferrals=()=>apiFetch<Referral[]>(`${root}/referrals`);
export const listReferralLedger=()=>apiFetch<ReferralLedgerEntry[]>(`${root}/referral-ledger`);
export const reviewReferral=(id:string,status:"Approved"|"Rejected")=>apiFetch<Referral>(`${root}/referrals/${id}/review`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({status})});
export const listCompensationRules=()=>apiFetch<CompensationRule[]>(`${root}/compensation-rules`);
export const listInstallmentPlans=()=>apiFetch<InstallmentPlan[]>(`${root}/installment-plans`);
export const listSettlements=()=>apiFetch<CurrencySettlement[]>(`${root}/settlements`);
export const listAdmissionCampaigns=()=>apiFetch<AdmissionCampaign[]>(`${root}/admission-campaigns`);
export const queueAdmissionCampaign=(id:string)=>apiFetch<{queued:number}>(`${root}/admission-campaigns/${id}/queue`,{method:"POST"});
