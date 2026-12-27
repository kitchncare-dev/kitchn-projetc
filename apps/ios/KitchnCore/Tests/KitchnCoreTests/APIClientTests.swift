import Foundation
import Testing

@testable import KitchnCore

@Suite("Client de l'API")
struct APIClientTests {
  private let server = FakeServer()

  @Test("envoie le jeton et lit la réponse")
  func reading() async throws {
    let api = try makeAPI(server, MemoryTokenStore("refresh-0"))
    await server.on("POST v1/auth/refresh", Sample.tokens("1"))
    await server.on("GET v1/me", Sample.me())
    await server.on("GET v1/me/organizations", Sample.organizations)

    let account = try await api.account()
    #expect(account.user.fullName == "Camille Durand")
    #expect(account.organizations.map(\.name) == ["Froid Service"])
    #expect(account.organizations.first?.spaceLabel == "Espace technicien")
    #expect(account.organizations.first?.roleLabel == "Technicien")
    let last = try #require(await server.requests.last)
    #expect(last.value(forHTTPHeaderField: "Authorization") == "Bearer access-1")
    #expect(last.url?.query == "limit=100")
  }

  @Test("un type ou un rôle inconnu garde un libellé neutre")
  func unknownValues() throws {
    let json =
      #"{"id": "o", "type": "NEW", "legal_name": "Essai", "role": "NEW", "permissions": []}"#
    let organization = try JSONDecoder().decode(Organization.self, from: Data(json.utf8))
    #expect(organization.spaceLabel == "Organisation")
    #expect(organization.roleLabel == "Membre")
    #expect(organization.name == "Essai")
  }

  @Test("distingue refus, coupure et réponse illisible")
  func failures() async throws {
    let api = try makeAPI(server, MemoryTokenStore())
    let route = "POST v1/auth/password-reset/request"
    await server.on(route, .refusal(429, "too_many_requests", "Trop de requêtes."))
    await #expect(
      throws: APIError.refused(status: 429, code: "too_many_requests", message: "Trop de requêtes.")
    ) { try await api.requestPasswordReset(email: "a@example.com") }

    await server.on(route, .init(status: 502, body: "Bad Gateway"))
    await #expect(throws: APIError.unreadable) {
      try await api.requestPasswordReset(email: "a@example.com")
    }

    await server.cutNetwork()
    await #expect(throws: APIError.unreachable) {
      try await api.requestPasswordReset(email: "a@example.com")
    }
  }

  @Test("un message technique du serveur n'est jamais montré")
  func messages() {
    let failure = APIError.refused(status: 500, code: "internal_error", message: "stack")
    #expect(!failure.message.contains("stack"))
    let refusal = APIError.refused(status: 409, code: "x", message: "Déjà répondu")
    #expect(refusal.message == "Déjà répondu")
  }
}
