import Foundation

/// Le même devis, dit au technicien (mêmes termes que sur le site, apps/web/lib/technician/offers.ts).
extension Quote {
  /// Le technicien a une réponse à donner.
  public var needsTechnician: Bool {
    allows(.revise) || allows(.proposeSlots) && (hasProposedSlot || version.slots.isEmpty)
  }

  /// Accepté ou planifié : la réparation peut se faire.
  public var isAgreed: Bool { status == .accepted || status == .scheduled }

  /// Créneaux qu'il a proposés, tant que le rendez-vous n'est pas pris
  public var proposedSlots: [Slot] { chosenSlot == nil ? version.slots : [] }

  public var technicianTitle: String {
    switch status {
    case .submitted: "Envoyé : en attente du choix du client"
    case .accepted: "Accepté : intervention immédiate"
    case .toSchedule where customerSlot != nil: "Le client propose un créneau"
    case .toSchedule where version.slots.isEmpty: "À vous de proposer des créneaux"
    case .toSchedule: "Le client choisit un créneau"
    case .scheduled: "Planifié"
    case .refused: "Refusé par le client"
    case .expired: "Expiré sans réponse"
    case .reopened: "Rouvert : proposez une nouvelle version"
    case .unknown: "Devis"
    }
  }

  public var technicianExplanation: String? {
    switch status {
    case .submitted: return "Choix du client attendu avant \(decisionDeadline.time)."
    case .toSchedule:
      guard let limit = schedulingDeadline?.dayAndTime else { return nil }
      if customerSlot != nil { return "Votre réponse est attendue avant le \(limit)." }
      return version.slots.isEmpty
        ? "Le client planifie la réparation : répondez avant le \(limit)."
        : "Créneau à choisir avant le \(limit)."
    default: return nil
    }
  }

  /// Lignes à reprendre dans une nouvelle version.
  var editableLines: [QuoteForm.Line] {
    version.lines.map { line in
      let french = Locale(identifier: "fr_FR")
      return QuoteForm.Line(
        kind: QuoteForm.Kind(rawValue: line.kind) ?? .other, label: line.label,
        quantity: line.quantity.formatted(.number.grouping(.never).locale(french)),
        price: (Decimal(line.unitPriceCents) / 100).formatted(
          .number.grouping(.never).precision(.fractionLength(2)).locale(french)),
        vat: line.vat ?? 2000)
    }
  }
}
