import Foundation
import Observation

/// Version en vigueur d'un document légal (`LegalDocumentDto`).
public struct LegalDocument: Decodable, Equatable, Identifiable, Sendable {
  public let id: String
  let type: String
  let version: String
  /// Absente tant que le texte n'est pas en ligne
  public let url: URL?
  let publishedAt: Date

  public var title: String {
    switch type {
    case "TERMS": "Conditions générales d'utilisation"
    case "PRIVACY": "Politique de confidentialité"
    default: "Document"
    }
  }

  public var detail: String { "Version \(version), publiée le \(publishedAt.day)" }

  enum CodingKeys: String, CodingKey {
    case id, type, version, url
    case publishedAt = "published_at"
  }
}

/// Documents légaux à accepter avant d'ouvrir son espace, comme sur le site.
@MainActor
@Observable
public final class LegalScreen {
  public enum State: Equatable, Sendable {
    case loading
    case loaded([LegalDocument])
    case failed(message: String)
  }

  public private(set) var state = State.loading
  public private(set) var isAccepting = false
  public private(set) var error: String?
  private let session: AppSession
  private let pendingIDs: [String]

  public init(session: AppSession, account: Account) {
    self.session = session
    pendingIDs = account.user.pendingLegalIDs
  }

  public func load() async {
    state = .loading
    do throws(APIError) {
      let documents = try await session.api.legalDocuments().filter { pendingIDs.contains($0.id) }
      // Une version plus récente a pu être publiée depuis la lecture du compte
      state =
        documents.isEmpty ? .failed(message: APIError.unreadable.message) : .loaded(documents)
    } catch {
      guard !Task.isCancelled else { return }
      if error == .sessionEnded { return session.end() }
      state = .failed(message: error.message)
    }
  }

  /// Accepte les versions affichées, et elles seules.
  public func accept() async {
    guard !isAccepting, case .loaded(let documents) = state else { return }
    isAccepting = true
    error = nil
    defer { isAccepting = false }
    do throws(APIError) {
      try await session.accept(legalDocumentIDs: documents.map(\.id))
    } catch {
      if error == .sessionEnded { session.end() } else { self.error = error.message }
    }
  }
}

extension APIClient {
  /// `GET /v1/legal-documents/current`
  func legalDocuments() async throws(APIError) -> [LegalDocument] {
    try await sendPublic("GET", "v1/legal-documents/current").decoded()
  }

  /// `POST /v1/me/legal-acceptances`
  func accept(legalDocumentIDs ids: [String]) async throws(APIError) {
    _ = try await send("POST", "v1/me/legal-acceptances", body: ["legal_document_ids": ids])
  }
}
