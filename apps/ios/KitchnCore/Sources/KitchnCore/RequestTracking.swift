import Foundation

/// Suivi d'une demande : la fiche, ses étapes et le code à donner au technicien.
public struct RequestTracking: Equatable, Sendable {
  public let request: ServiceRequest
  public let details: RequestDetails
  public let steps: [RequestStep]
  public let startCode: StartCode?
  /// Le code n'a pas pu être lu : à distinguer d'un code qui ne sert plus
  public let isStartCodeUnavailable: Bool
  /// Frais d'une nouvelle recherche, au barème du moment ; absents s'ils n'ont pas pu être lus
  public let relaunchFee: String?
  public let diagnosis: Diagnosis?
  public let quote: Quote?
  /// Diagnostic ou devis illisible : à distinguer d'un devis pas encore envoyé
  public let isQuoteUnavailable: Bool
  /// Dès que l'intervention a commencé
  public let closing: Closing?
  /// `nil` s'il n'a pas pu être lu
  public let unreadMessages: Int?

  /// La conversation s'ouvre quand un technicien accepte la demande.
  public var hasConversation: Bool { details.assignment != nil }

  public var attachments: [Media] {
    details.attachments.map {
      $0.file.media(path: "v1/service-requests/\(request.id)/attachments/\($0.id)/download")
    }
  }

  public var photosBefore: [Media] { photos(kind: "BEFORE") }
  public var photosAfter: [Media] { photos(kind: "AFTER") }

  private func photos(kind: String) -> [Media] {
    let path = "v1/service-requests/\(request.id)/intervention/photos"
    return (closing?.report?.photos ?? []).filter { $0.kind == kind }.map {
      $0.file.media(path: "\(path)/\($0.id)/download")
    }
  }

  /// Avancement plus précis que le statut : le technicien peut être en route ou déjà arrivé.
  public var phase: String {
    guard request.status == .assigned, let assignment = details.assignment else {
      return request.status.label
    }
    // Le technicien est venu, puis reparti : la réparation se fera plus tard
    switch quote?.status {
    case .toSchedule: return "Réparation à planifier"
    case .scheduled: return "Réparation planifiée"
    default: break
    }
    if assignment.arrivedAt != nil { return RequestStatus.inProgress.label }
    return assignment.travelStartedAt == nil ? request.status.label : "Technicien en route"
  }

  public var arrival: String? {
    guard request.status == .assigned, let assignment = details.assignment,
      assignment.arrivedAt == nil, let expected = assignment.expectedArrivalAt
    else { return nil }
    return assignment.lateSince == nil
      ? "Arrivée prévue vers \(expected.time)"
      : "En retard : arrivée prévue vers \(expected.time)"
  }
}

/// Ce que la fiche ajoute à la liste (`ServiceRequestDto`).
public struct RequestDetails: Decodable, Equatable, Sendable {
  struct Person: Decodable, Equatable, Sendable {
    let firstName: String
    let lastName: String

    /// « Prénom N. » : le nom complet du technicien n'est jamais affiché.
    var shortName: String {
      let initial = lastName.trimmingCharacters(in: .whitespaces).prefix(1).uppercased()
      return initial.isEmpty ? firstName : "\(firstName) \(initial)."
    }

    enum CodingKeys: String, CodingKey {
      case firstName = "first_name"
      case lastName = "last_name"
    }
  }

  struct Assignment: Decodable, Equatable, Sendable {
    let technician: Person
    let assignedAt: Date
    let travelStartedAt: Date?
    let arrivedAt: Date?
    let expectedArrivalAt: Date?
    let lateSince: Date?

    enum CodingKeys: String, CodingKey {
      case technician
      case assignedAt = "assigned_at"
      case travelStartedAt = "travel_started_at"
      case arrivedAt = "arrived_at"
      case expectedArrivalAt = "expected_arrival_at"
      case lateSince = "late_since"
    }
  }

  /// Relance plus chère, proposée quand personne n'a répondu à une demande urgente
  struct PriceIncrease: Decodable, Equatable, Sendable {
    let newFeeCents: Int?

    enum CodingKeys: String, CodingKey { case newFeeCents = "new_travel_fee_cents" }
  }

  struct Attachment: Decodable, Equatable, Sendable {
    let id: String
    let file: StoredMedia

    init(from decoder: any Decoder) throws {
      id = try decoder.container(keyedBy: CodingKeys.self).decode(String.self, forKey: .id)
      file = try StoredMedia(from: decoder)
    }

    enum CodingKeys: String, CodingKey { case id }
  }

  public let description: String
  let author: Person
  let travelFeeCents: Int?
  let currency: String?
  let cancelReason: String?
  let assignment: Assignment?
  let priceIncrease: PriceIncrease?
  let attachments: [Attachment]

  public var technicianName: String? { assignment?.technician.shortName }
  public var travelFee: String? { travelFeeCents.map { money($0, currency: currency) } }
  /// Frais demandés si la personne accepte la relance plus chère
  public var increasedFee: String? {
    priceIncrease?.newFeeCents.map { money($0, currency: currency) }
  }

  enum CodingKeys: String, CodingKey {
    case description, currency, assignment, attachments
    case priceIncrease = "price_increase"
    case author = "created_by"
    case travelFeeCents = "travel_fee_cents"
    case cancelReason = "cancel_reason"
  }
}

/// Code que la personne donne au technicien à son arrivée ou au rendez-vous.
public struct StartCode: Decodable, Equatable, Sendable {
  public let code: String
  public let isLocked: Bool
  let purpose: String
  let presenceMinutes: Int
  let allowedActions: [String]

  /// Un code qui marche n'a pas besoin d'être remplacé.
  public var canRenew: Bool { isLocked && allowedActions.contains("renew") }

  public var title: String {
    purpose == "SCHEDULED_START"
      ? "Code à donner au technicien au rendez-vous" : "Code à donner au technicien à son arrivée"
  }

  public var help: String {
    if isLocked {
      return "Bloqué après trop d'erreurs de saisie."
    }
    return purpose == "SCHEDULED_START"
      ? "Il démarre ainsi la réparation ; sans code, il peut démarrer après \(presenceMinutes) minutes sur place."
      : "Il valide ainsi son arrivée tout de suite ; sans code, elle est validée après \(presenceMinutes) minutes sur place."
  }

  enum CodingKeys: String, CodingKey {
    case code, purpose
    case isLocked = "locked"
    case presenceMinutes = "presence_minutes"
    case allowedActions = "allowed_actions"
  }
}

/// Changement de statut (`StatusHistoryEntryDto`).
struct StatusChange: Decodable, Equatable, Sendable {
  let id: String
  let from: RequestStatus?
  let to: RequestStatus
  let reason: String?
  let date: Date

  enum CodingKeys: String, CodingKey {
    case id, reason
    case from = "from_status"
    case to = "to_status"
    case date = "occurred_at"
  }
}

/// Étape passée du suivi.
public struct RequestStep: Equatable, Identifiable, Sendable {
  public let id: String
  public let title: String
  public let detail: String?
  public let date: Date

  static func steps(
    request: ServiceRequest, details: RequestDetails, history: [StatusChange],
    diagnosis: Diagnosis?, quote: Quote?
  ) -> [RequestStep] {
    var steps: [RequestStep] = []
    func add(_ id: String, _ title: String, _ date: Date?, detail: String? = nil) {
      guard let date else { return }
      steps.append(RequestStep(id: id, title: title, detail: detail, date: date))
    }

    guard request.status != .draft else {
      add("draft", "Brouillon, pas encore envoyé", request.createdAt)
      return steps
    }
    add(
      "submitted", "Demande envoyée", request.submittedAt, detail: "Par \(details.author.firstName)"
    )
    for change in history {
      switch change.to {
      case .submitted where change.from != nil && change.from != .draft:
        add(change.id, "Recherche relancée", change.date, detail: change.reason)
      case .noTechnician:
        add(change.id, "Aucun technicien disponible", change.date, detail: change.reason)
      case .inProgress: add(change.id, "Intervention commencée", change.date)
      default: break
      }
    }
    if let assignment = details.assignment {
      add(
        "assigned", "Technicien trouvé", assignment.assignedAt,
        detail: assignment.technician.shortName)
      add("travel", "Technicien en route", assignment.travelStartedAt)
      add("arrived", "Arrivée sur place", assignment.arrivedAt)
    }
    add("diagnosis", "Diagnostic envoyé", diagnosis?.createdAt, detail: diagnosis?.title)
    steps += quote?.steps ?? []
    switch request.status {
    case .completed: add("closed", "Intervention terminée", request.closedAt)
    case .cancelled:
      add("closed", "Demande annulée", request.closedAt, detail: details.cancelReason)
    default: break
    }
    return steps.sorted { $0.date < $1.date }
  }
}
