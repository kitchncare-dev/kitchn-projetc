import Foundation
import Testing

@testable import KitchnCore

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

@MainActor
@Suite("Documents légaux à accepter")
struct LegalTests {
  private static let documents = "GET v1/legal-documents/current"
  private static let acceptances = "POST v1/me/legal-acceptances"
  private let server = FakeServer()

  private func openedSession() async throws -> (AppSession, Account) {
    await server.on("POST v1/auth/refresh", Sample.tokens("2"))
    await server.on("GET v1/me", Sample.me(pendingLegal: #""t2""#), Sample.me())
    await server.on("GET v1/me/organizations", Sample.organizations)
    await server.on(
      Self.documents,
      .init(
        body: """
          [{"id": "t2", "type": "TERMS", "version": "2", "url": "https://example.com/cgu",
            "published_at": "2026-12-01T09:00:00.000Z"},
           {"id": "p1", "type": "PRIVACY", "version": "1", "url": null,
            "published_at": "2026-01-01T09:00:00.000Z"}]
          """))
    let session = AppSession(api: try makeAPI(server, MemoryTokenStore("refresh-1")))
    await session.start()
    guard case .acceptingTerms(let account) = session.state else {
      Issue.record("État inattendu : \(session.state)")
      throw APIError.unreadable
    }
    return (session, account)
  }

  @Test("seule la version en attente est montrée ; acceptée, l'espace s'ouvre")
  func accept() async throws {
    let (session, account) = try await openedSession()
    let screen = LegalScreen(session: session, account: account)
    await screen.load()
    guard case .loaded(let documents) = screen.state else {
      Issue.record("Documents non lus")
      return
    }
    #expect(documents.map(\.title) == ["Conditions générales d'utilisation"])
    #expect(documents.first?.detail == "Version 2, publiée le 1 décembre 2026")

    await server.on(Self.acceptances, .refusal(503, "unavailable"), .init(status: 204))
    await screen.accept()
    #expect(screen.error == APIError.unreadable.message)
    guard case .acceptingTerms = session.state else {
      Issue.record("L'espace ne doit pas s'ouvrir après un échec")
      return
    }
    await screen.accept()
    let body = try #require(
      await server.requests.last { $0.url?.path.hasSuffix("legal-acceptances") == true }?.httpBody)
    #expect(
      try JSONDecoder().decode([String: [String]].self, from: body) == [
        "legal_document_ids": ["t2"]
      ])
    guard case .signedIn = session.state else {
      Issue.record("L'espace doit s'ouvrir")
      return
    }
  }

  @Test("documents illisibles : un nouvel essai est proposé, rien n'est accepté")
  func unreadable() async throws {
    let (session, account) = try await openedSession()
    let screen = LegalScreen(session: session, account: account)
    await server.cutNetwork()
    await screen.load()
    #expect(screen.state == .failed(message: APIError.unreachable.message))
    await screen.accept()
    #expect(await server.count(Self.acceptances) == 0)
  }
}
