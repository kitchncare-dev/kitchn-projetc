import Foundation
import Testing

@testable import KitchnCore

@MainActor
@Suite("État du service")
struct ServiceStatusTests {
  private func status(_ transport: FakeTransport) throws -> ServiceStatus {
    let url = try #require(URL(string: "https://api.example.com"))
    return ServiceStatus(api: APIClient(baseURL: url, transport: transport))
  }

  @Test("passe du chargement au service disponible")
  func available() async throws {
    let status = try status(FakeTransport(body: #"{"version": "1.2.3"}"#))
    #expect(status.state == .loading)
    await status.load()
    #expect(status.state == .available(version: "1.2.3"))
  }

  @Test("dit quoi faire quand le téléphone est hors ligne")
  func offline() async throws {
    let status = try status(FakeTransport(offline: true))
    await status.load()
    #expect(status.state == .failed(message: "Vérifiez votre connexion, puis réessayez."))
  }
}
