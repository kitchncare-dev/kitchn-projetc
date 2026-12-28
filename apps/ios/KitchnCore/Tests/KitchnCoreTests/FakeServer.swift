import Foundation
import Testing

@testable import KitchnCore

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

/// API simulée : une réponse par route (« GET v1/me »), et la liste des appels reçus. Aucun test n'appelle le réseau.
actor FakeServer: HTTPTransport {
  struct Answer: Sendable {
    var status = 200
    var body = ""

    static func refusal(_ status: Int, _ code: String, _ detail: String = "Refus.") -> Answer {
      Answer(status: status, body: #"{"detail": "\#(detail)", "code": "\#(code)"}"#)
    }
  }

  private(set) var calls: [String] = []
  private(set) var requests: [URLRequest] = []
  private var answers: [String: [Answer]] = [:]
  private var offline = false

  /// Réponses successives d'une route ; la dernière se répète.
  func on(_ route: String, _ answers: Answer...) { on(route, answers: answers) }
  func on(_ route: String, answers: [Answer]) { self.answers[route] = answers }
  func cutNetwork(_ cut: Bool = true) { offline = cut }
  func count(_ route: String) -> Int { calls.filter { $0 == route }.count }

  func send(_ request: URLRequest) async throws -> (body: Data, status: Int) {
    let path = request.url?.path.trimmingCharacters(in: ["/"]) ?? ""
    let route = "\(request.httpMethod ?? "") \(path)"
    calls.append(route)
    requests.append(request)
    if offline { throw URLError(.notConnectedToInternet) }
    guard var queue = answers[route], let answer = queue.first else {
      Issue.record("Route non prévue : \(route)")
      return (Data(), 500)
    }
    if queue.count > 1 {
      queue.removeFirst()
      answers[route] = queue
    }
    // Laisse les appels simultanés se croiser, comme avec un vrai réseau
    await Task.yield()
    return (Data(answer.body.utf8), answer.status)
  }
}

/// Trousseau simulé.
final class MemoryTokenStore: RefreshTokenStore, @unchecked Sendable {
  private let lock = NSLock()
  private var token: String?

  init(_ token: String? = nil) { self.token = token }

  func read() -> String? { lock.withLock { token } }
  func save(_ token: String) { lock.withLock { self.token = token } }
  func delete() { lock.withLock { token = nil } }
}

/// Données inventées, à la forme des DTO de l'API.
enum Sample {
  static func tokens(_ name: String, expiresIn: Int = 600) -> FakeServer.Answer {
    .init(
      body: """
        {"access_token": "access-\(name)", "refresh_token": "refresh-\(name)",
         "token_type": "Bearer", "expires_in": \(expiresIn), "session_id": "s"}
        """)
  }

  static func me(provisional: Bool = false, pendingLegal: String = "") -> FakeServer.Answer {
    .init(
      body: """
        {"id": "u1", "email": "camille@example.com", "email_verified": true, "first_name": "Camille",
         "last_name": "Durand", "phone": null, "status": "ACTIVE", "created_at": "2026-01-01T00:00:00.000Z",
         "provisional_account": \(provisional), "pending_legal_document_ids": [\(pendingLegal)], "has_photo": false}
        """)
  }

  static let organizations = FakeServer.Answer(
    body: """
      {"items": [{"id": "o1", "type": "TECHNICIAN", "legal_name": "Froid Service SARL",
       "trade_name": "Froid Service", "role": "TECHNICIAN_MEMBER", "permissions": []}], "total": 1}
      """)
}

func makeAPI(_ server: FakeServer, _ store: MemoryTokenStore) throws -> APIClient {
  let url = try #require(URL(string: "https://api.example.com"))
  return APIClient(baseURL: url, tokens: store, transport: server)
}
