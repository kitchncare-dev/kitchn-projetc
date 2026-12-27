#if DEBUG
  import Foundation
  import KitchnCore
  import Synchronization

  extension APIClient {
    static func fake(_ scenario: FakeAPI.Scenario) -> APIClient {
      APIClient(
        baseURL: URL(filePath: "/"),
        tokens: MemoryTokenStore(isSignedIn: scenario.isSignedIn),
        transport: FakeAPI(scenario: scenario))
    }
  }

  /// Réponses simulées des parcours : données inventées, aucun appel au réseau.
  struct FakeAPI: HTTPTransport {
    enum Scenario: String {
      /// Personne non connectée ; les identifiants sont acceptés
      case signedOut
      /// Personne non connectée ; les identifiants sont refusés
      case refused
      case signedIn
      case offline
      /// Compte créé par une société, mot de passe provisoire
      case provisional

      var isSignedIn: Bool { self != .signedOut && self != .refused }
    }

    let scenario: Scenario

    func send(_ request: URLRequest) async throws -> (body: Data, status: Int) {
      if scenario == .offline { throw URLError(.notConnectedToInternet) }
      switch request.url?.path().split(separator: "/").suffix(2).joined(separator: "/") {
      case "auth/login" where scenario == .refused:
        return answer(#"{"detail": "Refus.", "code": "invalid_credentials"}"#, status: 401)
      case "auth/login", "auth/refresh":
        return answer(
          #"{"access_token": "acces", "refresh_token": "renouvellement", "expires_in": 600}"#)
      case "v1/me":
        return answer(
          """
          {"id": "1", "email": "camille@example.com", "email_verified": true, "first_name": "Camille",
           "last_name": "Durand", "provisional_account": \(scenario == .provisional)}
          """)
      case "me/organizations":
        return answer(
          """
          {"items": [{"id": "1", "type": "TECHNICIAN", "legal_name": "Froid Service",
           "trade_name": null, "role": "TECHNICIAN_MEMBER"}]}
          """)
      case "auth/logout": return answer("", status: 204)
      case "password-reset/request": return answer("", status: 202)
      default: return answer(#"{"detail": "Introuvable.", "code": "not_found"}"#, status: 404)
      }
    }

    private func answer(_ body: String, status: Int = 200) -> (body: Data, status: Int) {
      (Data(body.utf8), status)
    }
  }

  private final class MemoryTokenStore: RefreshTokenStore {
    private let token: Mutex<String?>

    init(isSignedIn: Bool) { token = Mutex(isSignedIn ? "renouvellement" : nil) }

    func read() -> String? { token.withLock { $0 } }
    func save(_ token: String) { self.token.withLock { $0 = token } }
    func delete() { token.withLock { $0 = nil } }
  }
#endif
