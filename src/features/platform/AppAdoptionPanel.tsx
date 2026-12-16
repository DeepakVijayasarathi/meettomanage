import { useCallback } from "react";
import { getPlatformAppAdoption, optInPercent, type AcademyAppAdoption } from "@/api/appAdoption";
import { panel, tableHead, td, th, useLoader } from "./saasUi";

/** App adoption for every academy, for the platform operator. */
export default function AppAdoptionPanel({ token }: { token: string }) {
  const { data, loaded, error } = useLoader(useCallback(() => getPlatformAppAdoption(token), [token]), [] as AcademyAppAdoption[]);
  const number = `${td} text-right tabular-nums`;

  return (
    <section className={`${panel} overflow-hidden`} aria-labelledby="platform-app-adoption-title">
      <div className="border-b border-border bg-muted/35 px-5 py-4 sm:px-6">
        <h2 id="platform-app-adoption-title" className="console-heading text-lg font-semibold">App adoption</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Installs are devices seen in the last 90 days, active figures are people in the last 30 days, and notifications are the share of
          installations active in that time.
        </p>
      </div>
      {!loaded ? <p className="px-5 py-7 text-sm text-muted-foreground sm:px-6">Loading app adoption...</p>
        : error ? <p className="px-5 py-7 text-sm text-muted-foreground sm:px-6">Unable to load app adoption.</p>
        : data.length === 0 ? <p className="px-5 py-7 text-sm text-muted-foreground sm:px-6">No tenants yet.</p>
        : <div className="max-h-96 overflow-auto">
          <table className="w-full text-left text-sm">
            <thead className={tableHead}>
              <tr>
                <th className={th}>Academy</th>
                {["Web installs", "Web active", "Web notifications", "Native installs", "Native active", "Native notifications", "Browser push users"]
                  .map((label) => <th key={label} className={`${th} text-right`}>{label}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.map(({ tenantId, name, code, adoption }) => (
                <tr key={tenantId}>
                  <td className={td}>{name} <span className="font-mono text-xs text-muted-foreground">{code}</span></td>
                  {adoption ? <>
                    <td className={number}>{adoption.web.installs}</td>
                    <td className={number}>{adoption.web.activeUsers30d}</td>
                    <td className={number}>{optInPercent(adoption.web)}</td>
                    <td className={number}>{adoption.native.installs}</td>
                    <td className={number}>{adoption.native.activeUsers30d}</td>
                    <td className={number}>{optInPercent(adoption.native)}</td>
                    <td className={number}>{adoption.webPushUsers}</td>
                  </> : <td className={`${td} text-muted-foreground`} colSpan={7}>Unavailable</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>}
    </section>
  );
}
