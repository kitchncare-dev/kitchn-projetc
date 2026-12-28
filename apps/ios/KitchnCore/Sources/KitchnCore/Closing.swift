import Foundation

/// Fin d'une intervention : compte rendu, prix final et avis. Chaque partie peut manquer.
public struct Closing: Equatable, Sendable {
  public internal(set) var report: InterventionReport?
  public internal(set) var finalPrice: FinalPrice?
  public internal(set) var review: ReviewState?
  /// Une partie n'a pas pu être lue : à distinguer d'une partie qui n'existe pas encore
  public internal(set) var isUnavailable = false
}

/// Compte rendu du technicien (`InterventionDto`).
public struct InterventionReport: Decodable, Equatable, Sendable {
  public struct Part: Decodable, Equatable, Sendable {
    public let label: String
    let reference: String?
    let quantity: Decimal

    public var detail: String? { reference.map { "Réf. \($0)" } }
    public var count: String {
      "× \(quantity.formatted(.number.locale(Locale(identifier: "fr_FR"))))"
    }
  }

  struct Photo: Decodable, Equatable, Sendable {
    let id: String
    let kind: String
    let file: StoredMedia

    init(from decoder: any Decoder) throws {
      let container = try decoder.container(keyedBy: CodingKeys.self)
      id = try container.decode(String.self, forKey: .id)
      kind = try container.decode(String.self, forKey: .kind)
      file = try StoredMedia(from: decoder)
    }

    enum CodingKeys: String, CodingKey { case id, kind }
  }

  let startedAt: Date
  let completedAt: Date?
  let isBackInService: Bool?
  public let workDone: String?
  public let remark: String?
  public let parts: [Part]
  let photos: [Photo]
  let allowedActions: [String]?

  /// Démarrée et pas terminée : au technicien de poursuivre
  public var isOngoing: Bool { completedAt == nil }
  public var canAddPhoto: Bool { allowedActions?.contains("add_photo") == true }

  public var title: String {
    completedAt.map { "Terminée le \($0.dayAndTime)" }
      ?? "En cours depuis le \(startedAt.dayAndTime)"
  }

  public var outcome: String? {
    isBackInService.map { $0 ? "Équipement remis en service" : "Équipement non remis en service" }
  }

  enum CodingKeys: String, CodingKey {
    case remark, photos
    case startedAt = "started_at"
    case completedAt = "completed_at"
    case isBackInService = "back_in_service"
    case workDone = "work_done"
    case parts = "replaced_parts"
    case allowedActions = "allowed_actions"
  }
}

extension InterventionReport {
  /// Photo vue par le technicien, qui peut la retirer tant que l'intervention n'est pas terminée.
  public struct MissionPhoto: Equatable, Identifiable, Sendable {
    public let id: String
    public let media: Media
  }

  public func photos(_ kind: PhotoKind, missionID: String) -> [MissionPhoto] {
    photos(kind, under: "v1/assignments/\(missionID)/intervention/photos")
  }

  /// `under` : début de la route qui donne un lien vers chaque photo, selon qui regarde
  func photos(_ kind: PhotoKind, under path: String) -> [MissionPhoto] {
    photos.filter { $0.kind == kind.rawValue }.map {
      MissionPhoto(id: $0.id, media: $0.file.media(path: "\(path)/\($0.id)/download"))
    }
  }
}

/// Prix d'une demande clôturée, calculé par l'API (`FinalPriceDto`).
public struct FinalPrice: Decodable, Equatable, Sendable {
  let travelFeeCents: Int
  let quoteTotalCents: Int?
  let totalCents: Int
  let currency: String

  public var total: String { money(totalCents, currency: currency) }
  public var travelFee: String { money(travelFeeCents, currency: currency) }
  /// Absente si aucune réparation n'a été réalisée : seul le déplacement est dû
  public var repair: String? { quoteTotalCents.map { money($0, currency: currency) } }

  enum CodingKeys: String, CodingKey {
    case currency
    case travelFeeCents = "travel_fee_cents"
    case quoteTotalCents = "quote_total_cents"
    case totalCents = "total_cents"
  }
}

/// Avis sur l'intervention, ou le droit de le donner (`ReviewStateDto`).
public struct ReviewState: Decodable, Equatable, Sendable {
  public struct Review: Decodable, Equatable, Sendable {
    public let punctuality: Int
    public let competence: Int
    let text: String?
    let isHidden: Bool
    let author: String?
    let createdAt: Date

    public var comment: String? { isHidden ? "Commentaire masqué par l'administration." : text }
    public var signature: String {
      "Avis \(author.map { "de \($0), " } ?? "")le \(createdAt.day)"
    }

    enum CodingKeys: String, CodingKey {
      case punctuality = "punctuality_rating"
      case competence = "competence_rating"
      case text = "comment"
      case isHidden = "comment_hidden"
      case author = "author_first_name"
      case createdAt = "created_at"
    }
  }

  public let review: Review?
  let deadline: Date?
  let allowedActions: [String]

  public var canReview: Bool { review == nil && allowedActions.contains("review") }

  public var notice: String {
    let limit = deadline.map { "Vous pouvez noter jusqu'au \($0.day). " } ?? ""
    return "\(limit)Votre avis ne pourra plus être modifié."
  }

  enum CodingKeys: String, CodingKey {
    case review, deadline
    case allowedActions = "allowed_actions"
  }
}

/// Avis en cours de saisie : deux notes de 1 à 5 (0 : pas encore choisie) et un commentaire facultatif.
public struct ReviewDraft: Equatable, Sendable {
  private static let maximumLength = 1000

  public var punctuality = 0
  public var competence = 0
  public var comment = "" {
    didSet {
      if comment.count > Self.maximumLength { comment = String(comment.prefix(Self.maximumLength)) }
    }
  }

  public init() {}

  public var isComplete: Bool { punctuality > 0 && competence > 0 }
}

extension APIClient {
  /// Lu dès que l'intervention a commencé ; prix et avis, seulement une fois la demande clôturée.
  /// Une partie illisible garde sa valeur précédente.
  func closing(requestID: String, isCompleted: Bool, previous: Closing?) async -> Closing {
    let path = "v1/service-requests/\(requestID)"
    var closing = previous ?? Closing()
    closing.isUnavailable = false
    async let report: InterventionReport? = ifFound("\(path)/intervention")
    async let price: FinalPrice? = isCompleted ? ifFound("\(path)/final-price") : nil
    async let review: ReviewState? = isCompleted ? ifFound("\(path)/review") : nil
    do { closing.report = try await report } catch { closing.isUnavailable = true }
    do { closing.finalPrice = try await price } catch { closing.isUnavailable = true }
    do { closing.review = try await review } catch { closing.isUnavailable = true }
    return closing
  }

  /// `POST /v1/service-requests/{id}/review` : une seule fois
  func review(requestID: String, _ draft: ReviewDraft, key: String) async throws(APIError) {
    let path = "v1/service-requests/\(requestID)/review"
    _ = try await send("POST", path, body: ReviewBody(draft), key: key)
  }

  /// `POST /v1/service-requests/{id}/start-code/renew` : l'ancien code ne sert plus
  func renewStartCode(requestID: String) async throws(APIError) {
    _ = try await send("POST", "v1/service-requests/\(requestID)/start-code/renew")
  }
}

private struct ReviewBody: Encodable, Sendable {
  let punctuality: Int
  let competence: Int
  let comment: String?

  init(_ draft: ReviewDraft) {
    punctuality = draft.punctuality
    competence = draft.competence
    let text = draft.comment.trimmingCharacters(in: .whitespacesAndNewlines)
    comment = text.isEmpty ? nil : text
  }

  enum CodingKeys: String, CodingKey {
    case punctuality = "punctuality_rating"
    case competence = "competence_rating"
    case comment
  }
}
