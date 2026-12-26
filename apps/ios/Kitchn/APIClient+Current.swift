import Foundation
import KitchnCore

extension APIClient {
  /// L'API de Config/Kitchn.xcconfig ou, pour un parcours XCUITest, des réponses simulées.
  static var current: APIClient {
    #if DEBUG
      if let scenario = ProcessInfo.processInfo.environment["KITCHN_FAKE_API"] {
        return APIClient(
          baseURL: URL(filePath: "/"), transport: FakeAPI(offline: scenario == "offline"))
      }
    #endif
    guard
      let address = Bundle.main.object(forInfoDictionaryKey: "KitchnAPIURL") as? String,
      let url = URL(string: address)
    else {
      fatalError("KITCHN_API_URL absente ou invalide dans Config/Kitchn.xcconfig")
    }
    return APIClient(baseURL: url)
  }
}

#if DEBUG
  /// Réponses simulées des parcours : données inventées, aucun appel au réseau.
  private struct FakeAPI: HTTPTransport {
    let offline: Bool

    func send(_ request: URLRequest) async throws -> (body: Data, status: Int) {
      if offline { throw URLError(.notConnectedToInternet) }
      switch request.url?.lastPathComponent {
      case "version": return (Data(#"{"version": "1.0.0"}"#.utf8), 200)
      default: return (Data(#"{"detail": "Introuvable.", "code": "not_found"}"#.utf8), 404)
      }
    }
  }
#endif
