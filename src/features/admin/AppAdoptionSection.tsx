import { RefreshCw } from "lucide-react";
import { getAppAdoption, optInPercent, type AppAdoption, type AppAdoptionChannel } from "@/api/appAdoption";
import { useApiData } from "@/api/hooks";
import { SectionHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiEnabled } from "@/lib/api";

/** The academy Admin's counts of who uses the installed web app and the native app. */
export function AppAdoptionSection() {
  const { data, loading, error, reload } = useApiData<AppAdoption | null>(getAppAdoption, null);
  if (!apiEnabled()) return null;

  const channels: [string, AppAdoptionChannel | undefined][] = [["Installed web app", data?.web], ["Native app", data?.native]];
  const empty = data && data.web.installs + data.native.installs === 0;

  return (
    <section className="mt-6" aria-labelledby="app-adoption-title">
      <SectionHeader
        id="app-adoption-title"
        title="App adoption"
        description="How many people use the app at your academy. Counts only, never who."
        actions={
          <Button variant="outline" size="sm" onClick={reload} disabled={loading}>
            <RefreshCw className={loading ? "animate-spin" : ""} /> Refresh
          </Button>
        }
      />
      <Card className="p-5">
        {error ? (
          <p role="alert" className="text-sm text-destructive">{error}</p>
        ) : !data ? (
          <p role="status" className="text-sm text-muted-foreground">Loading app adoption...</p>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>App</TableHead>
                  <TableHead className="text-right">Installs</TableHead>
                  <TableHead className="text-right">Active today</TableHead>
                  <TableHead className="text-right">Active 7 days</TableHead>
                  <TableHead className="text-right">Active 30 days</TableHead>
                  <TableHead className="text-right">Notifications on</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {channels.map(([label, channel]) => channel && (
                  <TableRow key={label}>
                    <TableCell className="font-medium">{label}</TableCell>
                    <TableCell className="text-right tabular-nums">{channel.installs}</TableCell>
                    <TableCell className="text-right tabular-nums">{channel.activeUsers24h}</TableCell>
                    <TableCell className="text-right tabular-nums">{channel.activeUsers7d}</TableCell>
                    <TableCell className="text-right tabular-nums">{channel.activeUsers30d}</TableCell>
                    <TableCell className="text-right tabular-nums">{optInPercent(channel)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <p className="mt-3 text-xs text-muted-foreground">
              {empty ? "No app has reported in yet. Figures appear once someone opens the installed app and signs in. " : ""}
              {data.activeUsers30d} of {data.eligibleUsers} active accounts used an app in the last 30 days. {data.webPushUsers} have browser
              notifications set up on some device. Active figures count people; installs count devices seen in the last 90 days.
            </p>
          </>
        )}
      </Card>
    </section>
  );
}
