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
    return APIClient(baseURL: url, tokens: keychain, transport: BackgroundTransport())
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

extension AppSession {
  static var current: AppSession {
    #if DEBUG
      // Parcours XCUITest : chacun part d'un téléphone vide
      if ProcessInfo.processInfo.environment["KITCHN_FAKE_API"] != nil {
        return AppSession(api: .current)
      }
    #endif
    return AppSession(
      api: .current, storage: URL.applicationSupportDirectory.appending(path: "Messages"))
  }
}

extension Date {
  /// Maintenant ; dans un parcours XCUITest, toujours le même jour, pour que ses captures ne changent pas.
  static var current: Date {
    #if DEBUG
      if ProcessInfo.processInfo.environment["KITCHN_FAKE_API"] != nil {
        return Date(timeIntervalSince1970: 1_798_104_600)  // 24 décembre 2026, 10:30 à Paris
      }
    #endif
    return .now
  }
}
