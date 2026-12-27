import Foundation
import Testing

@testable import KitchnCore

@Suite("Session et jetons")
struct SessionTests {
  private let server = FakeServer()
  private let store = MemoryTokenStore("refresh-0")
  private let refresh = "POST v1/auth/refresh"

  @Test("des appels simultanés partagent un seul renouvellement")
  func singleRenewal() async throws {
    let api = try makeAPI(server, store)
    await server.on(refresh, Sample.tokens("1"), Sample.tokens("2"))
    await server.on("GET v1/me", Sample.me())
    try await withThrowingTaskGroup(of: Void.self) { group in
      for _ in 0..<20 { group.addTask { _ = try await api.send("GET", "v1/me") } }
      try await group.waitForAll()
    }
    #expect(await server.count(refresh) == 1)
    #expect(store.read() == "refresh-1")
  }

  @Test("un jeton sur le point d'expirer est renouvelé avant l'appel")
  func expiring() async throws {
    let api = try makeAPI(server, store)
    await server.on(refresh, Sample.tokens("1", expiresIn: 10), Sample.tokens("2"))
    await server.on("GET v1/me", Sample.me())
    _ = try await api.send("GET", "v1/me")
    _ = try await api.send("GET", "v1/me")
    #expect(await server.count(refresh) == 2)
    #expect(store.read() == "refresh-2")
  }

  @Test("un jeton refusé est renouvelé une fois, puis l'appel repart")
  func rejectedToken() async throws {
    let api = try makeAPI(server, store)
    await server.on(refresh, Sample.tokens("1"), Sample.tokens("2"))
    await server.on("GET v1/me", .refusal(401, "unauthorized"), Sample.me())
    _ = try await api.send("GET", "v1/me")
    #expect(await server.count("GET v1/me") == 2)
    let last = try #require(await server.requests.last)
    #expect(last.value(forHTTPHeaderField: "Authorization") == "Bearer access-2")
  }

  @Test("toujours refusé après renouvellement : session finie, sans boucler")
  func rejectedTwice() async throws {
    let api = try makeAPI(server, store)
    await server.on(refresh, Sample.tokens("1"), Sample.tokens("2"))
    await server.on("GET v1/me", .refusal(401, "unauthorized"))
    await #expect(throws: APIError.sessionEnded) { try await api.send("GET", "v1/me") }
    #expect(await server.count("GET v1/me") == 2)
    #expect(store.read() == nil)
  }

  @Test("session révoquée ou compte suspendu : le jeton est oublié", arguments: [401, 403])
  func revoked(status: Int) async throws {
    let api = try makeAPI(server, store)
    await server.on(refresh, .refusal(status, "refresh_token_reused"))
    await #expect(throws: APIError.sessionEnded) { try await api.send("GET", "v1/me") }
    #expect(store.read() == nil)
  }

  @Test("hors ligne ou service en panne : la session est gardée")
  func offlineKeepsSession() async throws {
    let api = try makeAPI(server, store)
    await server.cutNetwork()
    await #expect(throws: APIError.unreachable) { try await api.send("GET", "v1/me") }
    await server.cutNetwork(false)
    await server.on(refresh, .init(status: 503, body: "indisponible"), Sample.tokens("1"))
    await server.on("GET v1/me", Sample.me())
    await #expect(throws: APIError.unreadable) { try await api.send("GET", "v1/me") }
    #expect(store.read() == "refresh-0")
    _ = try await api.send("GET", "v1/me")
  }

  @Test("une déconnexion pendant un renouvellement n'est pas annulée par sa réponse")
  func closedWhileRenewing() async throws {
    let store = store
    let (started, signal) = AsyncStream.makeStream(of: Void.self)
    let (release, resume) = AsyncStream.makeStream(of: Void.self)
    let session = Session(store: store) { _ in
      signal.yield()
      for await _ in release { break }
      return .success(Tokens(accessToken: "late", refreshToken: "late", expiresIn: 600))
    }
    let call = Task { try await session.accessToken() }
    for await _ in started { break }
    await session.close()
    resume.yield()
    await #expect(throws: APIError.sessionEnded) { try await call.value }
    #expect(store.read() == nil)
  }

  #if os(macOS)
    @Test("le trousseau garde, remplace et oublie le jeton")
    func keychain() {
      let keychain = KeychainTokenStore(service: "dev.kitchn.tests.\(UUID().uuidString)")
      defer { keychain.delete() }
      #expect(keychain.read() == nil)
      keychain.save("un")
      keychain.save("deux")
      #expect(keychain.read() == "deux")
      keychain.delete()
      #expect(keychain.read() == nil)
    }
  #endif
}
