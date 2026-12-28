import Foundation

/// Avis d'un client, vu par le technicien qui l'a reçu (`ReceivedReviewDto`).
public struct ReceivedReview: Decodable, Equatable, Sendable {
  struct Report: Decodable, Equatable, Sendable {
    let createdAt: Date
    let resolution: String?

    enum CodingKeys: String, CodingKey {
      case resolution
      case createdAt = "created_at"
    }
  }

  public let review: ReviewState.Review
  let report: Report?
  let allowedActions: [String]

  public var canReport: Bool { allowedActions.contains("report") }

  /// Suite donnée au signalement
  public var reportStatus: String? {
    guard let report else { return nil }
    return switch report.resolution {
    case "COMMENT_HIDDEN": "Signalement accepté : le commentaire est masqué."
    case "KEPT": "Signalement examiné : l'avis est conservé."
    default: "Signalé le \(report.createdAt.day), en attente de l'administration."
    }
  }

  public init(from decoder: any Decoder) throws {
    review = try ReviewState.Review(from: decoder)
    let container = try decoder.container(keyedBy: CodingKeys.self)
    report = try container.decodeIfPresent(Report.self, forKey: .report)
    allowedActions = try container.decode([String].self, forKey: .allowedActions)
  }

  enum CodingKeys: String, CodingKey {
    case report
    case allowedActions = "allowed_actions"
  }
}
