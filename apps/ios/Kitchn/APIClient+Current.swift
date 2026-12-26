import Foundation
import KitchnCore

extension APIClient {
  /// L'API de Config/Kitchn.xcconfig ou, pour un parcours XCUITest, des réponses simulées.
  static var current: APIClient {
    #if DEBUG
      if let name = ProcessInfo.processInfo.environment["KITCHN_FAKE_API"] {
        guard let scenario = FakeAPI.Scenario(rawValue: name) else {
          fatalError("Scénario inconnu : \(name)")
        }
        return .fake(scenario)
      }
    #endif
    guard
      let address = Bundle.main.object(forInfoDictionaryKey: "KitchnAPIURL") as? String,
      let url = URL(string: address)
    else {
      fatalError("KITCHN_API_URL absente ou invalide dans Config/Kitchn.xcconfig")
    }
    return APIClient(baseURL: url, tokens: keychain)
  }

  /// Le trousseau survit à la suppression de l'application : après une réinstallation, on repart déconnecté.
  private static var keychain: KeychainTokenStore {
    let store = KeychainTokenStore(service: Bundle.main.bundleIdentifier ?? "dev.kitchn.app")
    if !UserDefaults.standard.bool(forKey: "installed") {
      store.delete()
      UserDefaults.standard.set(true, forKey: "installed")
    }
    return store
  }
}
