import Foundation

/// Demande d'intervention, telle que la liste la donne (`ServiceRequestSummaryDto`).
public struct ServiceRequest: Decodable, Equatable, Identifiable, Sendable {
  public struct Establishment: Decodable, Equatable, Sendable {
    public let id: String
    public let name: String
  }

  public struct Equipment: Decodable, Equatable, Sendable {
    public let name: String

    enum CodingKeys: String, CodingKey { case name = "display_name" }
  }

  public let id: String
  public let establishment: Establishment
  public let equipment: Equipment
  public let status: RequestStatus
  public let createdAt: Date
  public let submittedAt: Date?
  /// Terminée ou annulée ; absente tant que la demande est ouverte
  public let closedAt: Date?
  let urgency: String
  let scheduledFor: Date?
  let allowedActions: [String]

  public var isUrgent: Bool { urgency == "URGENT" }

  /// « Normale » ou « Planifiée le… » ; rien pour une demande urgente, qui a sa propre pastille.
  public var urgencyLabel: String? {
    switch urgency {
    case "NORMAL": "Normale"
    case "SCHEDULED": scheduledFor.map { "Planifiée le \($0.dayAndTime)" } ?? "Planifiée"
    default: nil
    }
  }

  public var dateLabel: String {
    if let closedAt {
      return "\(status == .cancelled ? "Annulée" : "Terminée") le \(closedAt.day)"
    }
    if let submittedAt { return "Envoyée le \(submittedAt.day)" }
    return "Créée le \(createdAt.day)"
  }

  /// Décision que l'API attend de la personne, s'il y en a une.
  public var pendingDecision: String? {
    if allowedActions.contains("accept_price_increase") {
      return "Décision attendue : hausse des frais proposée"
    }
    if allowedActions.contains("relaunch") { return "Recherche à relancer ou demande à supprimer" }
    return nil
  }

  enum CodingKeys: String, CodingKey {
    case id, establishment, equipment, status, urgency
    case createdAt = "created_at"
    case submittedAt = "submitted_at"
    case closedAt = "closed_at"
    case scheduledFor = "scheduled_for"
    case allowedActions = "allowed_actions"
  }
}

public enum RequestStatus: String, Decodable, Sendable {
  case draft = "DRAFT"
  case submitted = "SUBMITTED"
  case assigned = "ASSIGNED"
  case inProgress = "IN_PROGRESS"
  case noTechnician = "NO_TECHNICIAN"
  case completed = "COMPLETED"
  case cancelled = "CANCELLED"
  /// Statut ajouté à l'API après cette version
  case unknown

  public init(from decoder: any Decoder) throws {
    let value = try decoder.singleValueContainer().decode(String.self)
    self = Self(rawValue: value) ?? .unknown
  }

  /// Mêmes libellés que sur le site (apps/web/lib/customer/requests.ts).
  public var label: String {
    switch self {
    case .draft: "Brouillon"
    case .submitted: "Recherche d'un technicien"
    case .assigned: "Technicien trouvé"
    case .inProgress: "Technicien sur place"
    case .noTechnician: "Aucun technicien disponible"
    case .completed: "Terminée"
    case .cancelled: "Annulée"
    case .unknown: "En cours"
    }
  }

  /// La demande peut avancer sans que la personne agisse.
  var isMoving: Bool {
    switch self {
    case .submitted, .assigned, .inProgress: true
    default: false
    }
  }
}
