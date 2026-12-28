import Foundation

/// Rapport du technicien sur place (`DiagnosisDto`).
public struct Diagnosis: Decodable, Equatable, Sendable {
  public let isCauseIdentified: Bool
  public let findings: String
  let createdAt: Date

  public var title: String { isCauseIdentified ? "Cause identifiée" : "Cause non identifiée" }

  enum CodingKeys: String, CodingKey {
    case findings
    case isCauseIdentified = "cause_identified"
    case createdAt = "created_at"
  }
}

/// Devis de la demande, version en vigueur (`QuoteDto`). Montants, délais et choix possibles viennent de l'API.
public struct Quote: Decodable, Equatable, Identifiable, Sendable {
  enum Status: String, Decodable, Sendable {
    case submitted = "SUBMITTED"
    case accepted = "ACCEPTED"
    case toSchedule = "TO_SCHEDULE"
    case scheduled = "SCHEDULED"
    case refused = "REFUSED"
    case expired = "EXPIRED"
    case reopened = "REOPENED"
    /// Statut ajouté à l'API après cette version
    case unknown

    init(from decoder: any Decoder) throws {
      let value = try decoder.singleValueContainer().decode(String.self)
      self = Self(rawValue: value) ?? .unknown
    }
  }

  public enum Action: String, Sendable {
    case accept, schedule, refuse
    case chooseSlot = "choose_slot"
    case proposeSlot = "propose_slot"
    /// Du technicien
    case revise
    case proposeSlots = "propose_slots"
    case acceptSlot = "accept_slot"
  }

  struct Change: Decodable, Equatable, Sendable {
    let to: Status
    let reason: String?
    let date: Date

    enum CodingKeys: String, CodingKey {
      case reason
      case to = "to_status"
      case date = "occurred_at"
    }
  }

  public let id: String
  let status: Status
  let version: Version
  let decisionDeadline: Date
  let schedulingDeadline: Date?
  let chosenSlot: Period?
  let customerSlot: Period?
  let history: [Change]
  let allowedActions: [String]

  public func allows(_ action: Action) -> Bool { allowedActions.contains(action.rawValue) }

  enum CodingKeys: String, CodingKey {
    case id, status, version, history
    case decisionDeadline = "decision_deadline"
    case schedulingDeadline = "scheduling_deadline"
    case chosenSlot = "chosen_slot"
    case customerSlot = "customer_slot"
    case allowedActions = "allowed_actions"
  }
}

// MARK: Prix

extension Quote {
  struct Version: Decodable, Equatable, Sendable {
    let note: String?
    let currency: String
    let lines: [Line]
    let slots: [Slot]
    let subtotalCents: Int
    let vatCents: Int
    let totalCents: Int
    let travelFeeCents: Int
    let totalWithTravelFeeCents: Int

    enum CodingKeys: String, CodingKey {
      case note, currency, lines, slots
      case subtotalCents = "subtotal_cents"
      case vatCents = "vat_cents"
      case totalCents = "total_cents"
      case travelFeeCents = "travel_fee_cents"
      case totalWithTravelFeeCents = "total_with_travel_fee_cents"
    }
  }

  struct Line: Decodable, Equatable, Sendable {
    let position: Int
    let kind: String
    let label: String
    let quantity: Decimal
    let unitPriceCents: Int
    let vat: Int?
    let totalCents: Int

    var kindLabel: String { (QuoteForm.Kind(rawValue: kind) ?? .other).label }

    enum CodingKeys: String, CodingKey {
      case position, kind, label, quantity
      case unitPriceCents = "unit_price_cents"
      case vat = "vat_rate_bp"
      case totalCents = "total_cents"
    }
  }

  /// Ligne du devis ou de ses totaux, prête à afficher.
  public struct Amount: Equatable, Identifiable, Sendable {
    public let id: Int
    public let label: String
    public let detail: String?
    public let price: String
  }

  public var note: String? { version.note }
  public var travelFee: String { price(version.travelFeeCents) }
  public var total: String { price(version.totalCents) }
  /// Réparation et déplacement ensemble : ce que la personne accepte en réparant maintenant
  public var immediateTotal: String { price(version.totalWithTravelFeeCents) }
  public var showsImmediateTotal: Bool { allows(.accept) || status == .accepted }

  public var lines: [Amount] {
    version.lines.map { line in
      let quantity = line.quantity.formatted(.number.locale(Locale(identifier: "fr_FR")))
      return Amount(
        id: line.position, label: line.label,
        detail: "\(line.kindLabel) · \(quantity) × \(price(line.unitPriceCents)) HT",
        price: price(line.totalCents))
    }
  }

  public var totals: [Amount] {
    [
      Amount(id: 0, label: "Total HT", detail: nil, price: price(version.subtotalCents)),
      Amount(id: 1, label: "TVA", detail: nil, price: price(version.vatCents)),
      Amount(id: 2, label: "Total TTC", detail: nil, price: total),
      Amount(id: 3, label: "Déplacement", detail: nil, price: travelFee),
    ]
  }

  private func price(_ cents: Int) -> String { money(cents, currency: version.currency) }
}

// MARK: Avancement

extension Quote {
  /// Une réponse est attendue de la personne : à montrer en premier.
  public var awaitsDecision: Bool {
    !awaitsTechnician && (allows(.accept) || allows(.schedule) || allows(.chooseSlot))
  }

  /// À planifier, au technicien d'agir : il n'a donné aucun créneau, ou celui de la personne attend sa réponse.
  private var awaitsTechnician: Bool {
    status == .toSchedule && (customerSlot != nil || version.slots.isEmpty)
  }

  public var title: String {
    switch status {
    case .submitted: "Devis à décider"
    case .accepted: "Devis accepté : réparation immédiate"
    case .toSchedule where customerSlot != nil: "Créneau proposé au technicien"
    case .toSchedule where version.slots.isEmpty: "En attente des créneaux du technicien"
    case .toSchedule: "Créneau à choisir"
    case .scheduled: "Réparation planifiée"
    case .refused: "Devis refusé"
    case .expired: "Devis expiré"
    case .reopened: "Nouvelle version attendue"
    case .unknown: "Devis"
    }
  }

  /// Rendez-vous retenu ou, à défaut, celui que la personne a proposé
  public var slot: String? { (chosenSlot ?? customerSlot)?.label }

  /// Ce qui est attendu, de qui, et jusqu'à quand.
  public var explanation: String? {
    switch status {
    case .submitted:
      return "Répondez avant \(decisionDeadline.time). Ensuite, la réparation sera à planifier."
    case .toSchedule:
      let next =
        if customerSlot != nil {
          "Le technicien l'accepte ou vous en propose d'autres."
        } else if version.slots.isEmpty {
          "Vous pouvez aussi lui proposer le vôtre."
        } else {
          "Choisissez l'un des créneaux du technicien, ou proposez le vôtre."
        }
      guard let schedulingDeadline else { return next }
      return
        "\(next) Sans accord avant le \(schedulingDeadline.dayAndTime), la demande est clôturée et seul le déplacement est dû."
    default: return nil
    }
  }

  var steps: [RequestStep] {
    history.enumerated().map { index, change in
      let title =
        switch change.to {
        case .submitted: "Devis reçu"
        case .toSchedule: "Réparation à planifier"
        case .accepted: "Devis accepté : réparation immédiate"
        case .scheduled: "Réparation planifiée"
        case .refused: "Devis refusé"
        case .expired: "Devis expiré"
        case .reopened: "Devis rouvert"
        case .unknown: "Devis mis à jour"
        }
      return RequestStep(
        id: "quote-\(index)", title: title, detail: change.reason, date: change.date)
    }
  }
}

// MARK: Créneaux

/// Du début à la fin d'un passage du technicien.
struct Period: Codable, Equatable, Sendable {
  let start: Date
  let end: Date

  /// « mar. 8 décembre à 09:00 – 11:00 »
  var label: String { "\(start.weekdayAndTime) – \(end.time)" }

  func encode(to encoder: any Encoder) throws {
    var container = encoder.container(keyedBy: CodingKeys.self)
    try container.encode(start.formatted(.iso8601), forKey: .start)
    try container.encode(end.formatted(.iso8601), forKey: .end)
  }

  enum CodingKeys: String, CodingKey {
    case start = "starts_at"
    case end = "ends_at"
  }
}

extension Quote {
  /// Créneau proposé par le technicien.
  public struct Slot: Decodable, Equatable, Identifiable, Sendable {
    public let id: String
    let period: Period

    public var label: String { period.label }

    public init(from decoder: any Decoder) throws {
      id = try decoder.container(keyedBy: CodingKeys.self).decode(String.self, forKey: .id)
      period = try Period(from: decoder)
    }

    enum CodingKeys: String, CodingKey { case id }
  }

  /// Créneaux parmi lesquels choisir ; aucun si ce n'est pas le moment
  public var slots: [Slot] { allows(.chooseSlot) ? version.slots : [] }
  public var hasProposedSlot: Bool { customerSlot != nil }
}

/// Créneau proposé par la personne, client ou technicien. Bornes de l'API : à venir, dans les 90 jours, 12 h au plus.
public struct SlotProposal: Equatable, Sendable {
  public static let durations = [1, 2, 3, 4, 6, 8, 12]

  public var start: Date
  /// En heures
  public var duration: Int
  public let range: ClosedRange<Date>

  public init(now: Date = .now, duration: Int = 2) {
    self.duration = duration
    // Une marge de part et d'autre : le temps de remplir et d'envoyer
    let earliest = now.addingTimeInterval(15 * 60)
    range = earliest...now.addingTimeInterval(90 * 24 * 3600)
    start = Date.atNine(daysFromNow: 1, now: now) ?? earliest
  }

  var period: Period {
    Period(start: start, end: start.addingTimeInterval(TimeInterval(duration * 3600)))
  }

  public var label: String { period.label }
}
