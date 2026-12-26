import Foundation
import Testing

@testable import KitchnCore

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

/// Réponse simulée : le corps et le statut, ou une coupure de réseau
struct FakeTransport: HTTPTransport {
  var body = ""
  var status = 200
  var offline = false

  func send(_ request: URLRequest) async throws -> (body: Data, status: Int) {
    #expect(request.url?.absoluteString == "https://api.example.com/version")
    if offline { throw URLError(.notConnectedToInternet) }
    return (Data(body.utf8), status)
  }
}

@Suite("Client de l'API")
struct APIClientTests {
  private func client(_ transport: FakeTransport) throws -> APIClient {
    APIClient(baseURL: try #require(URL(string: "https://api.example.com")), transport: transport)
  }

  @Test("lit la version de l'API")
  func version() async throws {
    let api = try client(FakeTransport(body: #"{"version": "1.2.3"}"#))
    #expect(try await api.version() == APIVersion(version: "1.2.3"))
  }

  @Test("rend le code et le message d'un refus de l'API")
  func refusal() async throws {
    let body = #"{"detail": "Trop de requêtes.", "code": "too_many_requests"}"#
    let api = try client(FakeTransport(body: body, status: 429))
    await #expect(
      throws: APIError.refused(status: 429, code: "too_many_requests", message: "Trop de requêtes.")
    ) {
      try await api.version()
    }
  }

  @Test("distingue une coupure de réseau d'une réponse illisible")
  func failures() async throws {
    let offline = try client(FakeTransport(offline: true))
    await #expect(throws: APIError.unreachable) { try await offline.version() }

    let page = try client(FakeTransport(body: "<html></html>"))
    await #expect(throws: APIError.unreadable) { try await page.version() }

    let gateway = try client(FakeTransport(body: "Bad Gateway", status: 502))
    await #expect(throws: APIError.unreadable) { try await gateway.version() }
  }
}
