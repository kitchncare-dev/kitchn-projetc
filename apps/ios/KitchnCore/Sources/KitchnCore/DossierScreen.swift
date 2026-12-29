import Foundation
import Observation

/// Type de justificatif demandé (`DocumentTypeDto`).
public struct ProofType: Decodable, Equatable, Identifiable, Sendable {
  let code: String
  public let label: String
  public let description: String?
  public let isRequired: Bool
  public let needsExpiry: Bool
  let isActive: Bool
  let position: Int
  public var id: String { code }

  enum CodingKeys: String, CodingKey {
    case code, label, description, position
    case isRequired = "is_required"
    case needsExpiry = "requires_expiry"
    case isActive = "is_active"
  }
}

/// Justificatif déposé (`TechnicianDocumentDto`).
public struct Proof: Decodable, Equatable, Identifiable, Sendable {
  public let id: String
  let typeCode: String
  public let name: String
  let type: String
  let expiresOn: String?
  let isExpired: Bool
  let expiresSoon: Bool
  let status: String
  let rejectionReason: String?
  let archivedAt: Date?
  let allowedActions: [String]

  public var canRemove: Bool { allowedActions.contains("archive") }
  /// Refusé ou expiré : il ne compte plus
  public var isInvalid: Bool { status == "REJECTED" || isExpired }

  /// « Accepté · expire le 31 décembre 2027 »
  public var detail: String {
    let state =
      switch status {
      case "REJECTED": rejectionReason.map { "Refusé : \($0)" } ?? "Refusé"
      case _ where isExpired: "Expiré"
      case "ACCEPTED": "Accepté"
      default: "En attente de vérification"
      }
    let expiry = expiresOn.flatMap { APIDay.label($0, precision: nil) }
      .map { day in
        isExpired
          ? "depuis le \(day)" : expiresSoon ? "expire bientôt, le \(day)" : "expire le \(day)"
      }
    return [state, expiry].compactMap(\.self).joined(separator: " · ")
  }

  public var media: Media {
    Media(
      path: "v1/me/technician-profile/documents/\(id)/download", type: type, state: .ready)
  }

  enum CodingKeys: String, CodingKey {
    case id, status
    case typeCode = "document_type"
    case name = "original_name"
    case type = "mime_type"
    case expiresOn = "expires_on"
    case isExpired = "is_expired"
    case expiresSoon = "expires_soon"
    case rejectionReason = "rejection_reason"
    case archivedAt = "archived_at"
    case allowedActions = "allowed_actions"
  }
}

/// Dossier du technicien (`TechnicianProfileDto`).
public struct Dossier: Decodable, Equatable, Sendable {
  public struct Company: Decodable, Equatable, Sendable {
    let legalName: String
    let tradeName: String?
    public let siret: String?
    let line1: String?
    let line2: String?
    let postalCode: String?
    let city: String?

    public var name: String { tradeName ?? legalName }
    public var address: String? {
      let town = [postalCode, city].compactMap(\.self).joined(separator: " ")
      return [line1, line2, town].compactMap(\.self).filter { !$0.isEmpty }
        .joined(separator: "\n").filled
    }

    enum CodingKeys: String, CodingKey {
      case siret, city
      case legalName = "legal_name"
      case tradeName = "trade_name"
      case line1 = "address_line1"
      case line2 = "address_line2"
      case postalCode = "postal_code"
    }
  }

  struct Missing: Decodable, Equatable, Sendable {
    let field: String
    let message: String
  }

  struct Compliance: Decodable, Equatable, Sendable {
    let status: String
    let deadline: String?
  }

  public let company: Company
  let status: String
  let submittedAt: Date?
  let decisionReason: String?
  let documents: [Proof]
  let missing: [Missing]
  let compliance: Compliance
  let allowedActions: [String]
  /// Dossier tenu par le responsable de l'équipe
  public let isTeamMember: Bool

  public var canUpload: Bool { allowedActions.contains("upload_document") }
  public var canSubmit: Bool { allowedActions.contains("submit") }
  /// Message de l'administration
  public var reason: String? { decisionReason?.filled }
  public var submitted: String? { submittedAt.map { "Envoyé le \($0.day)." } }

  /// L'entreprise se modifie sur le site ; les pièces manquantes se voient dans leur liste.
  public var companyProblem: String? {
    missing.first { !$0.field.hasPrefix("documents.") }.map {
      "\($0.message) : complétez votre entreprise sur le site."
    }
  }

  /// Mêmes textes que sur le site (apps/web/app/technicien/dossier/page.tsx).
  public var title: String { text.title }
  public var explanation: String { text.detail }

  private var text: (title: String, detail: String) {
    switch status {
    case "SUBMITTED":
      (
        "Dossier envoyé",
        "L'administration va le vérifier. Vous pouvez encore déposer une pièce qui expire ou a été refusée."
      )
    case "IN_REVIEW":
      (
        "Dossier en cours de vérification",
        "L'administration vérifie vos informations et vos justificatifs."
      )
    case "CHANGES_REQUESTED":
      (
        "Compléments demandés",
        "L'administration a besoin d'informations ou de pièces supplémentaires. Complétez votre dossier, puis renvoyez-le."
      )
    case "ACCEPTED":
      (
        "Dossier accepté",
        "Vous pouvez recevoir des demandes d'intervention. Gardez vos justificatifs à jour."
      )
    case "REFUSED":
      ("Dossier refusé", "L'administration n'a pas accepté votre dossier.")
    case "SUSPENDED":
      (
        "Compte technicien suspendu",
        "Vous ne recevez plus de demandes d'intervention pour le moment."
      )
    default:
      (
        "Dossier à compléter",
        "Déposez les pièces exigées, puis envoyez votre dossier : l'administration le vérifie avant votre première mission."
      )
    }
  }

  /// Dossier accepté dont une pièce exigée expire (R20).
  public var warning: String? {
    guard status == "ACCEPTED" else { return nil }
    let day = compliance.deadline.flatMap { APIDay.label(String($0.prefix(10)), precision: nil) }
    return switch compliance.status {
    case "GRACE_PERIOD":
      "Une pièce exigée a expiré. Déposez la nouvelle\(day.map { " avant le \($0)" } ?? "") pour continuer à recevoir des demandes."
    case "BLOCKED", "MISSING_DOCUMENTS":
      "Une pièce exigée manque ou a expiré : vous ne recevez plus de demandes tant qu'elle n'est pas à jour."
    default: nil
    }
  }

  enum CodingKeys: String, CodingKey {
    case documents, compliance
    case company = "organization"
    case status = "verification_status"
    case submittedAt = "submitted_at"
    case decisionReason = "decision_reason"
    case missing = "missing_requirements"
    case allowedActions = "allowed_actions"
    case isTeamMember = "team_member"
  }
}

/// Dossier du technicien : état, justificatifs et envoi à l'administration.
@MainActor
@Observable
public final class DossierScreen {
  /// Type de pièce, avec ce qui a été déposé
  public struct Item: Equatable, Identifiable, Sendable {
    public let type: ProofType
    public let proofs: [Proof]
    /// Rien de valable, ou bientôt expiré
    public let needsProof: Bool
    public var id: String { type.id }
  }

  public struct Content: Equatable, Sendable {
    public let dossier: Dossier
    public let required: [Item]
    /// Les pièces facultatives déposées d'abord
    public let optional: [Item]
  }

  public enum State: Equatable, Sendable {
    case loading
    case loaded(Content)
    case failed(message: String)
  }

  public private(set) var state = State.loading
  public private(set) var isChanging = false
  public private(set) var error: String?

  private let session: AppSession

  public init(session: AppSession) { self.session = session }

  public func clearError() { error = nil }
  /// Fichier refusé avant l'envoi.
  public func report(_ refusal: String) { error = refusal }

  public func refresh() async {
    if case .failed = state { state = .loading }
    do throws(APIError) {
      state = .loaded(try await read())
      error = nil
    } catch {
      guard !Task.isCancelled else { return }
      if error == .sessionEnded { return session.end() }
      if case .loaded = state {
        self.error = error.message
      } else {
        state = .failed(message: error.message)
      }
    }
  }

  private func read() async throws(APIError) -> Content {
    let dossier = try await session.api.dossier()
    let types = dossier.isTeamMember ? [] : try await session.api.proofTypes()
    let proofs = dossier.documents.filter { $0.archivedAt == nil }
    let items = types.filter(\.isActive).sorted { $0.position < $1.position }.map { type in
      let own = proofs.filter { $0.typeCode == type.code }
      return Item(
        type: type, proofs: own,
        needsProof: !own.contains { !$0.isInvalid && !$0.expiresSoon })
    }
    let optional = items.filter { !$0.type.isRequired }
    return Content(
      dossier: dossier, required: items.filter(\.type.isRequired),
      optional: optional.filter { !$0.proofs.isEmpty } + optional.filter(\.proofs.isEmpty))
  }

  /// Rend `true` une fois le justificatif enregistré. Le même fichier garde sa clé d'un essai à l'autre.
  public func upload(_ file: UploadedFile, as type: ProofType, expiresOn: Date?) async -> Bool {
    if type.needsExpiry, expiresOn == nil {
      error = "Indiquez la date d'expiration inscrite sur le document."
      return false
    }
    return await change { api throws(APIError) in
      try await api.upload(
        file, typeCode: type.code, expiresOn: expiresOn.map(APIDay.text))
    }
  }

  public func remove(_ proof: Proof) async {
    _ = await change { api throws(APIError) in try await api.archive(proofID: proof.id) }
  }

  public func submit() async {
    _ = await change { api throws(APIError) in try await api.submitDossier() }
  }

  private func change(
    _ action: @MainActor (APIClient) async throws(APIError) -> Void
  ) async -> Bool {
    guard !isChanging else { return false }
    isChanging = true
    error = nil
    defer { isChanging = false }
    do throws(APIError) {
      try await action(session.api)
    } catch {
      if error == .sessionEnded { session.end() } else { self.error = error.message }
      return false
    }
    await refresh()
    return true
  }
}

extension APIClient {
  /// `GET /v1/me/technician-profile`
  func dossier() async throws(APIError) -> Dossier {
    try await send("GET", "v1/me/technician-profile").decoded()
  }

  /// `GET /v1/technician-document-types`
  func proofTypes() async throws(APIError) -> [ProofType] {
    try await send("GET", "v1/technician-document-types").decoded()
  }

  /// `POST /v1/me/technician-profile/documents`
  func upload(
    _ file: UploadedFile, typeCode: String, expiresOn: String?
  ) async throws(APIError) {
    let file = file.with(field: "document_type", typeCode)
      .with(field: "expires_on", expiresOn ?? "")
    _ = try await send("POST", "v1/me/technician-profile/documents", file: file, key: file.key)
  }

  /// `POST /v1/me/technician-profile/documents/{id}/archive`
  func archive(proofID: String) async throws(APIError) {
    _ = try await send("POST", "v1/me/technician-profile/documents/\(proofID)/archive")
  }

  /// `POST /v1/me/technician-profile/submit`
  func submitDossier() async throws(APIError) {
    _ = try await send("POST", "v1/me/technician-profile/submit")
  }
}
