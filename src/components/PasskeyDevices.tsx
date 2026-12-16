import { useEffect, useState } from "react";
import { Fingerprint, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { isThisDevice, listPasskeyDevices, removePasskeyDevice, type PasskeyDevice } from "@/api/passkey";
import { getMyAccount } from "@/api/account";
import { userMessage } from "@/lib/api";
import { getViewAs } from "@/lib/authStorage";
import { formatDate } from "@/lib/utils";

/** Security setting: the devices that can sign in to this account with a fingerprint or face. */
export function PasskeyDevices() {
  const [devices, setDevices] = useState<PasskeyDevice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<PasskeyDevice | null>(null);
  // A "view as parent" tab is look-only and these are the parent's own devices.
  const viewingAs = !!getViewAs();

  useEffect(() => {
    if (viewingAs) return;
    listPasskeyDevices()
      .then(setDevices)
      .catch((e) => setError(userMessage(e, "Couldn't load your registered devices.")));
  }, [viewingAs]);

  if (viewingAs) return null;

  async function remove(device: PasskeyDevice) {
    await removePasskeyDevice(device, devices?.length === 1, async () => (await getMyAccount()).email);
    setDevices((list) => list?.filter((d) => d.id !== device.id) ?? null);
  }

  return (
    <div className="mt-2 flex flex-col gap-3 border-t pt-4">
      <div className="flex items-start gap-2">
        <Fingerprint className="mt-0.5 h-5 w-5 text-muted-foreground" />
        <div>
          <p className="text-sm font-semibold">Fingerprint and face sign-in</p>
          <p className="text-xs text-muted-foreground">
            {devices?.length === 0 ? "No devices are registered." : "Devices that can sign in to your account without your PIN."}
          </p>
        </div>
      </div>

      {!!devices?.length && (
        <ul className="flex flex-col gap-2">
          {devices.map((device) => (
            <li key={device.id} className="flex items-center gap-3 rounded-lg border px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {device.deviceName}
                  {isThisDevice(device) && <span className="text-muted-foreground"> (this device)</span>}
                </p>
                <p className="text-xs text-muted-foreground">
                  Added {formatDate(device.addedAtUtc)} · {device.lastUsedAtUtc ? `Last used ${formatDate(device.lastUsedAtUtc)}` : "Not used yet"}
                </p>
                {!device.active && <p className="text-xs text-destructive">Stopped working when your PIN changed.</p>}
              </div>
              <Button variant="ghost" size="sm" aria-label={`Remove ${device.deviceName}`} onClick={() => setRemoving(device)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      {error && <p className="text-sm font-medium text-destructive">{error}</p>}

      <ConfirmDialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
        title="Remove this device?"
        description={removing ? `${removing.deviceName} will no longer be able to sign in with a fingerprint or face.` : undefined}
        confirmLabel="Remove"
        destructive
        onConfirm={() => (removing ? remove(removing) : undefined)}
      />
    </div>
  );
}
