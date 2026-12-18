import { useState } from "react";
import { BadgeIndianRupee, BookOpenCheck, CalendarClock, Gift, Megaphone, RefreshCw, WalletCards } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useApiData } from "@/api/hooks";
import { formatCurrency } from "@/lib/utils";
import { userMessage } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { listAdmissionCampaigns,listCompensationRules,listInstallmentPlans,listReferralLedger,listReferrals,listSettlements,queueAdmissionCampaign,reviewReferral } from "@/api/growthOperations";

type Tab="referrals"|"payouts"|"installments"|"curriculum"|"settlements"|"campaigns";
const tabs:[Tab,string,typeof Gift][]=[
  ["referrals","Referral cashback",Gift],["payouts","Teacher formulas",BadgeIndianRupee],["installments","Installment schedules",CalendarClock],
  ["curriculum","Curriculum progression",BookOpenCheck],["settlements","Currency settlement",WalletCards],["campaigns","Renewal campaigns",Megaphone],
];
const money=(amount:number,currency:string)=>formatCurrency(amount,currency);
function Empty({children}:{children:string}){return <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">{children}</p>}

export default function GrowthOperations(){
 const [tab,setTab]=useState<Tab>("referrals"); const {toast}=useToast();
 const referrals=useApiData(listReferrals,[]); const ledger=useApiData(listReferralLedger,[]); const rules=useApiData(listCompensationRules,[]);
 const plans=useApiData(listInstallmentPlans,[]); const settlements=useApiData(listSettlements,[]); const campaigns=useApiData(listAdmissionCampaigns,[]);
 const [busy,setBusy]=useState<string|null>(null);
 const act=async(id:string,status:"Approved"|"Rejected")=>{setBusy(id);try{await reviewReferral(id,status);referrals.reload();ledger.reload();toast({title:`Referral ${status.toLowerCase()}`});}catch(e){toast({title:"Could not update referral",description:userMessage(e),variant:"error"});}finally{setBusy(null)}};
 const queue=async(id:string)=>{setBusy(id);try{const x=await queueAdmissionCampaign(id);toast({title:`${x.queued} families queued`});campaigns.reload();}catch(e){toast({title:"Could not queue campaign",description:userMessage(e),variant:"error"});}finally{setBusy(null)}};
 return <div><PageHeader title="Growth & Finance Operations" description="Referral rewards, flexible teacher pay, installment schedules, academic progression, international settlements and course-renewal campaigns." />
 <div className="mb-5 grid gap-2 sm:grid-cols-2 xl:grid-cols-6">{tabs.map(([id,label,Icon])=><button key={id} onClick={()=>setTab(id)} className={`rounded-xl border p-3 text-left text-sm font-medium transition ${tab===id?"border-primary bg-primary/5 text-primary":"bg-card hover:border-primary/40"}`}><Icon className="mb-2 h-4 w-4"/>{label}</button>)}</div>
 <Card className="p-5">
 {tab==="referrals"&&<><h2 className="mb-4 font-semibold">Referral approvals and cashback ledger</h2>{referrals.data.length===0?<Empty>No referrals yet. Referral codes created through admissions will appear here.</Empty>:<div className="space-y-3">{referrals.data.map(r=><div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"><div><p className="font-medium">{r.code} · {r.referralProgram.name}</p><p className="text-xs text-muted-foreground">{r.source||"Direct referral"} · {r.status}</p></div>{r.status!=="Approved"&&r.status!=="Rejected"&&<div className="flex gap-2"><Button size="sm" disabled={busy===r.id} onClick={()=>void act(r.id,"Approved")}>Approve cashback</Button><Button size="sm" variant="outline" disabled={busy===r.id} onClick={()=>void act(r.id,"Rejected")}>Reject</Button></div>}</div>)}</div>}<h3 className="mb-2 mt-6 text-sm font-semibold">Ledger</h3>{ledger.data.length===0?<Empty>No cashback transactions yet.</Empty>:ledger.data.map(x=><div key={x.id} className="flex justify-between border-b py-2 text-sm"><span>{x.description}</span><span className={x.amount<0?"text-destructive":"text-success"}>{money(x.amount,x.currency)}</span></div>)}</>}
 {tab==="payouts"&&<><h2 className="mb-4 font-semibold">Teacher compensation formulas</h2>{rules.data.length===0?<Empty>No formula rules configured; legacy per-minute and batch rates remain active.</Empty>:rules.data.map(x=><div key={x.id} className="flex justify-between border-b py-3 text-sm"><div><p className="font-medium">{x.course?.name||"All courses"} · {x.formula}</p><p className="text-xs text-muted-foreground">Effective {x.effectiveFrom}{x.effectiveTo?` to ${x.effectiveTo}`:""}</p></div><span>{money(x.rate,x.currency)}</span></div>)}</>}
 {tab==="installments"&&<><h2 className="mb-4 font-semibold">Formal installment schedules</h2>{plans.data.length===0?<Empty>No installment schedules created yet.</Empty>:plans.data.map(p=><div key={p.id} className="mb-4 rounded-lg border p-3"><p className="font-medium">{p.invoice.invoiceNumber} · {p.status}</p><div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{p.schedules.map(s=><div key={s.id} className="rounded-md bg-muted/50 p-2 text-xs"><p>#{s.sequence} · {s.dueDate}</p><p className="font-medium">{money(s.amountPaid,p.invoice.currency)} / {money(s.amount,p.invoice.currency)}</p><p>{s.status}</p></div>)}</div></div>)}</>}
 {tab==="curriculum"&&<><h2 className="mb-4 font-semibold">Structured curriculum and progression</h2><p className="text-sm text-muted-foreground">Courses now support ordered levels, modules, lessons, learning outcomes and assessments, with required/pass-mark rules and an individual progress record for every child. Curriculum editing is available from the selected course; teachers update progress from the student record.</p></>}
 {tab==="settlements"&&<><h2 className="mb-4 font-semibold">Multi-currency reconciliation</h2>{settlements.data.length===0?<Empty>No gateway settlements imported yet.</Empty>:settlements.data.map(x=><div key={x.id} className="grid grid-cols-2 gap-2 border-b py-3 text-sm md:grid-cols-4"><span>{money(x.chargedAmount,x.chargedCurrency)}</span><span>→ {money(x.settlementAmount,x.settlementCurrency)}</span><span>Net {money(x.netSettlementAmount,x.settlementCurrency)}</span><span>{x.status}</span></div>)}</>}
 {tab==="campaigns"&&<><h2 className="mb-4 font-semibold">Course completion and next-batch campaigns</h2>{campaigns.data.length===0?<Empty>No admission campaigns configured yet.</Empty>:campaigns.data.map(x=><div key={x.id} className="flex flex-wrap items-center justify-between gap-3 border-b py-3"><div><p className="font-medium">{x.name}</p><p className="text-xs text-muted-foreground">{x.triggerCourse.name} → {x.nextCourse?.name||x.nextBatch?.name||"next admission"} · {x.status}</p></div><Button size="sm" variant="outline" disabled={busy===x.id||x.status!=="Active"} onClick={()=>void queue(x.id)}><RefreshCw className="h-4 w-4"/>Queue eligible families</Button></div>)}</>}
 </Card></div>
}
