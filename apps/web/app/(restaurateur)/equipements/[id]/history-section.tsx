"use client";

import { useRef, useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { SelectField } from "@/components/customer/select-field";
import { Button } from "@/components/ui/button";
import { cardClass } from "@/components/ui/card-list";
import { TextField } from "@/components/ui/field";
import { declareHistoryEntry, withdrawHistoryEntry } from "@/lib/customer/equipment-detail-actions";
import { HISTORY_KINDS, HISTORY_KIND_LABEL, type HistoryEntry } from "@/lib/customer/equipment-detail";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { cn } from "@/lib/utils";

// Historique technique (R12, F09) : frise des pannes et réparations, déclarées par le restaurateur ou vérifiées
// (interventions de la plateforme). Une entrée déclarée se retire avec un motif ; elle reste visible, barrée.

const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });

export function HistorySection({
  equipmentId,
  entries,
  canDeclare,
}: {
  equipmentId: string;
  entries: HistoryEntry[];
  canDeclare: boolean;
}) {
  const { run, pending, offline, message, busy } = useOnlineAction();
  const [declaring, setDeclaring] = useState(false);
  const [kind, setKind] = useState("");
  const [occurredOn, setOccurredOn] = useState("");
  const [description, setDescription] = useState("");
  const [withdrawing, setWithdrawing] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const key = useRef<string | null>(null);

  function declare() {
    key.current ??= crypto.randomUUID();
    const sent = key.current;
    run(() => declareHistoryEntry(equipmentId, { kind, occurred_on: occurredOn, description }, sent), "Ajouté à l'historique", () => {
      key.current = null;
      setDeclaring(false);
      setKind("");
      setOccurredOn("");
      setDescription("");
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {canDeclare && !declaring ? (
        <Button variant="outline" size="touch" className="self-start" onPress={() => setDeclaring(true)}>
          Déclarer une panne ou une réparation
        </Button>
      ) : null}
      {declaring ? (
        <div className="flex flex-col gap-4 border-y border-border py-4">
          <SelectField
            label="Type"
            value={kind}
            onChange={(value) => { key.current = null; setKind(value); }}
            placeholder="Choisir"
            options={HISTORY_KINDS.map((value) => ({ value, label: HISTORY_KIND_LABEL[value] }))}
          />
          <div className="flex flex-col gap-2">
            <label htmlFor="history-date" className="text-sm font-medium">
              Date <span className="font-normal text-muted-foreground">(facultatif)</span>
            </label>
            <input
              id="history-date"
              type="date"
              value={occurredOn}
              onChange={(event) => { key.current = null; setOccurredOn(event.target.value); }}
              className="block h-12 w-full min-w-0 rounded-full border border-input bg-card px-5 text-base outline-none focus-visible:border-ring focus-visible:ring-4 focus-visible:ring-ring/20 transition-[border-color,box-shadow] duration-200 hover:border-foreground/60"
            />
          </div>
          <TextField
            label="Description"
            multiline
            maxLength={2000}
            inputClassName="min-h-24"
            value={description}
            onChange={(value) => { key.current = null; setDescription(value); }}
          />
          <ActionNotes offline={offline} what="compléter l'historique" message={message} />
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button size="touch" isDisabled={busy || !kind || !description.trim()} onPress={declare} isPending={pending}>
              {pending ? "Envoi…" : "Ajouter"}
            </Button>
            <Button variant="outline" size="touch" isDisabled={pending} onPress={() => setDeclaring(false)}>
              Annuler
            </Button>
          </div>
        </div>
      ) : null}

      {entries.length === 0 ? (
        <p className="text-muted-foreground">Aucune panne ni réparation enregistrée.</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {entries.map((entry) => {
            const withdrawn = entry.withdrawn_at !== null;
            return (
              <li key={entry.id} className={cn(cardClass, "flex flex-col gap-2", withdrawn && "border-dashed bg-transparent")}>
                <div className={cn("min-w-0", withdrawn && "text-muted-foreground line-through")}>
                  <p className="font-medium">
                    {HISTORY_KIND_LABEL[entry.kind]}
                    <span className="font-normal text-muted-foreground">
                      {" "}· {dateFormat.format(new Date(entry.occurred_on ?? entry.created_at))}
                      {entry.source === "VERIFIED" ? " · Vérifié" : ""}
                    </span>
                  </p>
                  <p className="text-sm whitespace-pre-line">{entry.description}</p>
                </div>
                {withdrawn && entry.withdrawal_reason ? (
                  <p className="text-sm text-muted-foreground">Retiré : {entry.withdrawal_reason}</p>
                ) : null}
                {entry.allowed_actions.includes("withdraw") && withdrawing !== entry.id ? (
                  <Button variant="ghost" size="touch" className="-ml-4 self-start px-4 text-destructive" onPress={() => { setReason(""); setWithdrawing(entry.id); }}>
                    Retirer
                  </Button>
                ) : null}
                {withdrawing === entry.id ? (
                  <div className="flex flex-col gap-3">
                    <TextField label="Motif" maxLength={500} value={reason} onChange={setReason} />
                    <ActionNotes offline={offline} what="retirer l'entrée" message={message} />
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Button
                        variant="destructive"
                        size="touch"
                        isDisabled={busy || !reason.trim()}
                        onPress={() => run(() => withdrawHistoryEntry(equipmentId, entry.id, reason), "Entrée retirée", () => setWithdrawing(null))}
                       isPending={pending}>
                        {pending ? "Envoi…" : "Retirer"}
                      </Button>
                      <Button variant="outline" size="touch" isDisabled={pending} onPress={() => setWithdrawing(null)}>
                        Annuler
                      </Button>
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
      {!declaring && !withdrawing ? <ActionNotes offline={false} what="" message={message} /> : null}
    </div>
  );
}
